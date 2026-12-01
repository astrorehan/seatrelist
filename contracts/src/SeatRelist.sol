// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {IERC4906} from "@openzeppelin/contracts/interfaces/IERC4906.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC721Metadata} from "@openzeppelin/contracts/token/ERC721/extensions/IERC721Metadata.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

interface IReceiveWithAuthorization {
    function receiveWithAuthorization(
        address from, address to, uint256 value, uint256 validAfter, uint256 validBefore,
        bytes32 nonce, uint8 v, bytes32 r, bytes32 s
    ) external;
}

interface IERC5192 {
    event Locked(uint256 tokenId);
    event Unlocked(uint256 tokenId);

    function locked(uint256 tokenId) external view returns (bool);
}

/// @notice One event and its ticket categories. All prices use the payment token's base units.
contract SeatRelist is EIP712, ReentrancyGuard, IERC721Metadata, IERC4906, IERC5192 {
    using SafeERC20 for IERC20;

    struct EventConfig {
        address paymentToken;
        address organizer;
        address treasury;
        address queueOperator;
        uint64 saleClose;
        uint64 resaleClose;
        uint64 checkInOpen;
        uint64 checkInClose;
        uint64 maxOfferDuration;
        string name;
        address serviceFeeRecipient;
        uint16 serviceFeeBps;
    }

    struct TierConfig {
        uint256 price;
        uint32 capacity;
        string name;
    }

    struct ImportedTicket {
        address holder;
        uint256 tierId;
    }

    struct Tier {
        uint256 price;
        uint32 capacity;
        uint32 sold;
    }

    struct Ticket {
        address holder;
        uint64 ownershipVersion;
        uint64 listingId;
        uint64 lastOfferId;
        uint256 tierId;
        bool listed;
        bool checkedIn;
    }

    struct Offer {
        address buyer;
        uint64 id;
        uint64 expiresAt;
    }

    struct OfferReference {
        uint256 ticketId;
        uint64 offerId;
    }

    struct Gate {
        uint64 epoch;
        bool enabled;
    }

    struct PaymentAuthorization {
        uint64 validAfter;
        uint64 validBefore;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    enum StandbyRevocation {
        Revoked,
        AlreadyRevoked,
        StaleNonce
    }

    error InvalidConfiguration();
    error InvalidAddress();
    error InvalidTier();
    error InvalidTicket();
    error InvalidPurchaseId();
    error PurchaseAlreadySettled(uint256 ticketId);
    error PrimarySaleClosed();
    error SoldOut();
    error TierStillAvailable();
    error Unauthorized();
    error ResaleClosed();
    error TicketAlreadyListed();
    error StaleListing();
    error ActiveOfferExists();
    error BuyerHasActiveOffer(uint256 ticketId);
    error InvalidExpiry();
    error OfferUnavailable();
    error CheckInClosed();
    error AlreadyCheckedIn();
    error InvalidCheckInPermit();
    error EventIsCancelled();
    error CancellationClosed();
    error RefundUnavailable();
    error StandbyRevokedByBuyer();
    error InvalidImportSize();
    error ImportAlreadyIssued();
    error TicketLocked();
    error ReleaseTooEarly();
    error NoProceeds();
    error IncorrectPayment();

    event PrimaryPurchased(
        bytes32 indexed purchaseId, uint256 indexed ticketId, uint256 indexed tierId, address buyer, uint256 amount
    );
    event TicketImported(uint256 indexed ticketId, uint256 indexed tierId, address indexed holder);
    event TicketListed(uint256 indexed ticketId, uint64 indexed listingId, address indexed holder);
    event ListingWithdrawn(uint256 indexed ticketId, uint64 indexed listingId);
    event OfferReserved(
        uint256 indexed ticketId, uint64 indexed listingId, uint64 offerId, address indexed buyer, uint64 expiresAt
    );
    event TicketResold(
        uint256 indexed ticketId,
        uint64 indexed offerId,
        address indexed seller,
        address buyer,
        uint256 amount,
        uint64 newVersion
    );
    event TicketCheckedIn(uint256 indexed ticketId, address indexed holder, address indexed gate, uint64 version);
    event QueueOperatorChanged(address indexed previousOperator, address indexed newOperator);
    event GateChanged(address indexed gate, uint64 epoch, bool enabled);
    event EventCancelled(address indexed treasury, uint256 amount);
    event TicketRefunded(uint256 indexed ticketId, uint256 indexed tierId, address indexed holder, uint256 amount);
    event StandbyFilled(uint256 indexed ticketId, uint64 indexed offerId, bytes32 indexed orderRef, address buyer);
    event StandbyRevoked(uint256 indexed tierId, address indexed buyer, bytes32 indexed nonce);
    event StandbyRevocationSkipped(
        uint256 indexed tierId, address indexed buyer, bytes32 indexed nonce, StandbyRevocation outcome
    );
    event EscrowReleased(
        address indexed treasury,
        address indexed feeRecipient,
        uint256 primaryAmount,
        uint256 importBacking,
        uint256 fee
    );

    bytes32 public constant CHECK_IN_TYPEHASH = keccak256(
        "CheckIn(uint256 ticketId,uint64 ownershipVersion,address holder,address gate,uint64 gateEpoch,uint64 deadline)"
    );

    IERC20 public immutable paymentToken;
    address public immutable organizer;
    address public immutable treasury;
    uint64 public immutable saleClose;
    uint64 public immutable resaleClose;
    uint64 public immutable checkInOpen;
    uint64 public immutable checkInClose;
    uint64 public immutable maxOfferDuration;
    uint256 public immutable tierCount;
    address public immutable serviceFeeRecipient;
    uint16 public immutable serviceFeeBps;
    uint256 public constant productVersion = 5;
    uint16 public constant MAX_SERVICE_FEE_BPS = 100;
    uint256 public constant MAX_IMPORT_SIZE = 50;
    uint256 private constant MAX_EVENT_NAME_BYTES = 300;
    uint256 private constant MAX_CATEGORY_NAME_BYTES = 180;

    string public name;
    string public constant symbol = "SEAT";

    address public queueOperator;
    uint256 public nextTicketId = 1;
    bool public cancelled;
    /// @notice Face value held for outstanding tickets until refunded or released.
    uint256 public refundableAmount;
    /// @notice The paid primary portion of escrow eligible for a fee on release.
    uint256 public primaryProceeds;
    mapping(uint256 ticketId => bool) public refundClaimed;
    mapping(address owner => uint256) private ownedBalance;
    mapping(address buyer => mapping(bytes32 purchaseId => uint256 ticketId)) public primaryPurchaseTicket;
    mapping(address gate => Gate) public gates;
    mapping(bytes32 batch => bool) public importIssued;

    mapping(uint256 tierId => Tier) private tiers;
    mapping(uint256 ticketId => Ticket) private tickets;
    mapping(uint256 ticketId => Offer) private offers;
    mapping(uint256 tierId => mapping(address buyer => OfferReference)) private buyerOffers;
    mapping(uint256 tierId => mapping(address buyer => uint256)) private standbyEpoch;
    mapping(bytes32 nonce => bool) private revokedStandby;
    mapping(uint256 tierId => string) private categoryNames;

    constructor(EventConfig memory config, TierConfig[] memory categories, address[] memory initialGates)
        EIP712("SeatRelist", "1")
    {
        if (
            config.paymentToken.code.length == 0 || config.organizer == address(0) || config.treasury == address(0)
                || categories.length == 0 || config.saleClose <= block.timestamp
                || config.saleClose > config.resaleClose || config.resaleClose > config.checkInOpen
                || config.checkInOpen >= config.checkInClose || config.maxOfferDuration == 0
                || config.treasury == address(this) || config.serviceFeeBps > MAX_SERVICE_FEE_BPS
                || (config.serviceFeeBps != 0
                    && (config.serviceFeeRecipient == address(0) || config.serviceFeeRecipient == address(this)))
        ) revert InvalidConfiguration();
        _validateName(config.name, MAX_EVENT_NAME_BYTES);

        paymentToken = IERC20(config.paymentToken);
        organizer = config.organizer;
        treasury = config.treasury;
        saleClose = config.saleClose;
        resaleClose = config.resaleClose;
        checkInOpen = config.checkInOpen;
        checkInClose = config.checkInClose;
        maxOfferDuration = config.maxOfferDuration;
        tierCount = categories.length;
        serviceFeeRecipient = config.serviceFeeRecipient;
        serviceFeeBps = config.serviceFeeBps;
        name = config.name;

        for (uint256 index; index < categories.length; ++index) {
            TierConfig memory category = categories[index];
            if (category.price == 0 || category.capacity == 0) revert InvalidConfiguration();
            _validateName(category.name, MAX_CATEGORY_NAME_BYTES);
            tiers[index + 1] = Tier(category.price, category.capacity, 0);
            categoryNames[index + 1] = category.name;
        }
        _setQueueOperator(config.queueOperator);
        for (uint256 index; index < initialGates.length; ++index) {
            _setGate(initialGates[index], true);
        }
    }

    function setQueueOperator(address operator) external {
        if (msg.sender != organizer) revert Unauthorized();
        _setQueueOperator(operator);
    }

    function setGate(address gate, bool enabled) external {
        if (msg.sender != organizer) revert Unauthorized();
        _setGate(gate, enabled);
    }

    function getTier(uint256 tierId) external view returns (Tier memory) {
        return _tier(tierId);
    }

    function categoryName(uint256 tierId) external view returns (string memory) {
        _tier(tierId);
        return categoryNames[tierId];
    }

    function getTicket(uint256 ticketId) external view returns (Ticket memory) {
        return _ticket(ticketId);
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == type(IERC165).interfaceId || interfaceId == type(IERC721).interfaceId
            || interfaceId == type(IERC721Metadata).interfaceId || interfaceId == type(IERC5192).interfaceId
            || interfaceId == 0x49064906; // ERC-4906
    }

    function balanceOf(address owner) external view returns (uint256) {
        if (owner == address(0)) revert InvalidAddress();
        return ownedBalance[owner];
    }

    function ownerOf(uint256 tokenId) external view returns (address) {
        return _liveTicket(tokenId).holder;
    }

    function locked(uint256 tokenId) external view returns (bool) {
        _liveTicket(tokenId);
        return true;
    }

    function tokenURI(uint256 tokenId) external view returns (string memory) {
        Ticket storage ticket = _liveTicket(tokenId);
        string memory eventLabel = Strings.escapeJSON(name);
        string memory categoryLabel = Strings.escapeJSON(categoryNames[ticket.tierId]);
        string memory number = Strings.toString(tokenId);
        string memory status = cancelled ? "Cancelled" : (ticket.checkedIn ? "Checked in" : "Issued");
        string memory identity = string.concat(
            '{"name":"',
            eventLabel,
            " #",
            number,
            '","description":"SeatRelist admission ticket","attributes":[',
            '{"trait_type":"Event","value":"',
            eventLabel,
            '"},',
            '{"trait_type":"Category","value":"',
            categoryLabel,
            '"},'
        );
        string memory metadata = string.concat(
            identity,
            '{"trait_type":"Ticket number","value":"',
            number,
            '"},',
            '{"trait_type":"Status","value":"',
            status,
            '"}]}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(metadata)));
    }

    function getApproved(uint256 tokenId) external view returns (address) {
        _liveTicket(tokenId);
        return address(0);
    }

    function isApprovedForAll(address, address) external pure returns (bool) {
        return false;
    }

    function approve(address, uint256) external pure {
        revert TicketLocked();
    }

    function setApprovalForAll(address, bool) external pure {
        revert TicketLocked();
    }

    function transferFrom(address, address, uint256) external pure {
        revert TicketLocked();
    }

    function safeTransferFrom(address, address, uint256) external pure {
        revert TicketLocked();
    }

    function safeTransferFrom(address, address, uint256, bytes calldata) external pure {
        revert TicketLocked();
    }

    function getOffer(uint256 ticketId) external view returns (Offer memory offer, bool active) {
        _ticket(ticketId);
        offer = offers[ticketId];
        active = _isActive(offer);
    }

    function activeOfferFor(uint256 tierId, address buyer) public view returns (uint256 ticketId, uint64 offerId) {
        OfferReference memory offerRef = buyerOffers[tierId][buyer];
        Offer memory offer = offers[offerRef.ticketId];
        if (offer.id == offerRef.offerId && _isActive(offer)) {
            return (offerRef.ticketId, offerRef.offerId);
        }
    }

    modifier whenActive() {
        if (cancelled) revert EventIsCancelled();
        _;
    }

    function buyPrimary(uint256 tierId, bytes32 purchaseId)
        external
        nonReentrant
        whenActive
        returns (uint256 ticketId)
    {
        uint256 price;
        (ticketId, price) = _recordPrimary(tierId, purchaseId, msg.sender);
        _pullPayment(address(this), price);
    }

    /// @notice Settle a primary purchase with one EIP-3009 authorization.
    /// The authorization nonce commits to the chain, event, category, buyer, purchase ID, and price.
    function buyPrimaryWithAuthorization(
        uint256 tierId,
        bytes32 purchaseId,
        address buyer,
        PaymentAuthorization calldata authorization
    ) external nonReentrant whenActive returns (uint256 ticketId) {
        uint256 price;
        (ticketId, price) = _recordPrimary(tierId, purchaseId, buyer);
        if (authorization.validAfter >= authorization.validBefore || authorization.validBefore > saleClose) {
            revert InvalidExpiry();
        }
        _receiveAuthorizedPayment(buyer, price, _primaryNonce(tierId, buyer, purchaseId, price), authorization);
    }

    function primaryAuthorization(uint256 tierId, address buyer, bytes32 purchaseId)
        external
        view
        returns (bytes32 nonce, uint256 amount)
    {
        amount = _tier(tierId).price;
        nonce = _primaryNonce(tierId, buyer, purchaseId, amount);
    }

    function _primaryNonce(uint256 tierId, address buyer, bytes32 purchaseId, uint256 amount)
        private
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(keccak256("SeatRelist.Primary"), block.chainid, address(this), tierId, buyer, purchaseId, amount)
        );
    }

    function _recordPrimary(uint256 tierId, bytes32 purchaseId, address buyer)
        private
        returns (uint256 ticketId, uint256 price)
    {
        if (block.timestamp >= saleClose) revert PrimarySaleClosed();
        if (purchaseId == bytes32(0)) revert InvalidPurchaseId();
        uint256 previousTicket = primaryPurchaseTicket[buyer][purchaseId];
        if (previousTicket != 0) revert PurchaseAlreadySettled(previousTicket);

        (ticketId, price) = _issueTicket(tierId, buyer);
        primaryPurchaseTicket[buyer][purchaseId] = ticketId;
        primaryProceeds += price;
        refundableAmount += price;
        emit PrimaryPurchased(purchaseId, ticketId, tierId, buyer, price);
    }

    /// @notice Replace tickets sold elsewhere and escrow their face value from the organizer.
    /// The organizer must void the originals.
    function importTickets(ImportedTicket[] calldata rows) external nonReentrant whenActive {
        if (msg.sender != organizer) revert Unauthorized();
        if (block.timestamp >= saleClose) revert PrimarySaleClosed();
        if (rows.length == 0 || rows.length > MAX_IMPORT_SIZE) revert InvalidImportSize();
        bytes32 batch = keccak256(abi.encode(rows));
        if (importIssued[batch]) revert ImportAlreadyIssued();
        importIssued[batch] = true;

        uint256 amount = 0;
        for (uint256 i; i < rows.length; ++i) {
            ImportedTicket calldata row = rows[i];
            (uint256 ticketId, uint256 price) = _issueTicket(row.tierId, row.holder);
            amount += price;
            emit TicketImported(ticketId, row.tierId, row.holder);
        }
        refundableAmount += amount;
        _pullPayment(address(this), amount);
    }

    function _issueTicket(uint256 tierId, address holder) private returns (uint256 ticketId, uint256 price) {
        if (holder == address(0) || holder == treasury || holder == address(this)) revert InvalidAddress();
        Tier storage tier = _tier(tierId);
        if (tier.sold == tier.capacity) revert SoldOut();
        price = tier.price;
        ++tier.sold;
        ticketId = nextTicketId++;
        tickets[ticketId] = Ticket(holder, 1, 0, 0, tierId, false, false);
        ++standbyEpoch[tierId][holder];
        ++ownedBalance[holder];
        emit Transfer(address(0), holder, ticketId);
        emit Locked(ticketId);
    }

    function listForResale(uint256 ticketId) external whenActive {
        if (block.timestamp >= resaleClose) revert ResaleClosed();
        Ticket storage ticket = _ticket(ticketId);
        if (msg.sender != ticket.holder) revert Unauthorized();
        if (ticket.checkedIn) revert AlreadyCheckedIn();
        if (ticket.listed) revert TicketAlreadyListed();
        Tier storage tier = tiers[ticket.tierId];
        if (tier.sold < tier.capacity) revert TierStillAvailable();

        ++ticket.listingId;
        ticket.listed = true;
        emit TicketListed(ticketId, ticket.listingId, ticket.holder);
    }

    function withdrawListing(uint256 ticketId, uint64 listingId) external whenActive {
        if (block.timestamp >= resaleClose) revert ResaleClosed();
        Ticket storage ticket = _ticket(ticketId);
        if (msg.sender != ticket.holder) revert Unauthorized();
        if (!ticket.listed || ticket.listingId != listingId) revert StaleListing();
        if (_isActive(offers[ticketId])) revert ActiveOfferExists();

        _clearOffer(ticketId, ticket.tierId);
        ticket.listed = false;
        emit ListingWithdrawn(ticketId, listingId);
    }

    function reserveOffer(uint256 ticketId, uint64 listingId, uint64 lastOfferId, address buyer, uint64 expiresAt)
        external whenActive
    {
        _reserveOffer(ticketId, listingId, lastOfferId, buyer, expiresAt);
    }

    function _reserveOffer(uint256 ticketId, uint64 listingId, uint64 lastOfferId, address buyer, uint64 expiresAt)
        private returns (uint64 offerId)
    {
        if (msg.sender != queueOperator) revert Unauthorized();
        if (block.timestamp >= resaleClose) revert ResaleClosed();
        Ticket storage ticket = _ticket(ticketId);
        if (!ticket.listed || ticket.listingId != listingId || ticket.lastOfferId != lastOfferId) {
            revert StaleListing();
        }
        if (_isActive(offers[ticketId])) revert ActiveOfferExists();
        if (buyer == address(0) || buyer == ticket.holder || buyer == address(this)) revert InvalidAddress();
        if (expiresAt <= block.timestamp || expiresAt > resaleClose || expiresAt - block.timestamp > maxOfferDuration) {
            revert InvalidExpiry();
        }

        (uint256 activeTicket,) = activeOfferFor(ticket.tierId, buyer);
        if (activeTicket != 0) revert BuyerHasActiveOffer(activeTicket);

        _clearOffer(ticketId, ticket.tierId);
        offerId = ++ticket.lastOfferId;
        offers[ticketId] = Offer(buyer, offerId, expiresAt);
        buyerOffers[ticket.tierId][buyer] = OfferReference(ticketId, offerId);
        emit OfferReserved(ticketId, listingId, offerId, buyer, expiresAt);
    }

    /// @notice A one-ticket tUSD8 authorization for any listing in this category.
    /// Any purchase in the category invalidates earlier authorizations from this buyer.
    function standbyAuthorization(uint256 tierId, address buyer, bytes32 orderRef)
        public view returns (bytes32 nonce, uint256 amount, bool revoked)
    {
        amount = _tier(tierId).price;
        nonce = keccak256(abi.encode(
            keccak256("SeatRelist.Standby"), block.chainid, address(this), tierId, buyer,
            amount, standbyEpoch[tierId][buyer], orderRef
        ));
        revoked = revokedStandby[nonce];
    }

    /// @notice Revoke the given nonce and report whether it was current and newly revoked.
    function revokeStandby(uint256 tierId, bytes32 orderRef, bytes32 expectedNonce)
        external
        returns (StandbyRevocation outcome)
    {
        (bytes32 nonce,, bool revoked) = standbyAuthorization(tierId, msg.sender, orderRef);
        if (nonce != expectedNonce || revoked) {
            outcome = nonce != expectedNonce ? StandbyRevocation.StaleNonce : StandbyRevocation.AlreadyRevoked;
            emit StandbyRevocationSkipped(tierId, msg.sender, expectedNonce, outcome);
            return outcome;
        }
        revokedStandby[nonce] = true;
        emit StandbyRevoked(tierId, msg.sender, expectedNonce);
        return StandbyRevocation.Revoked;
    }

    function reserveStandbyOffer(
        uint256 ticketId, uint64 listingId, uint64 lastOfferId, address buyer, uint64 expiresAt,
        bytes32 orderRef, PaymentAuthorization calldata authorization
    ) external nonReentrant whenActive {
        if (authorization.validAfter >= authorization.validBefore || authorization.validBefore > resaleClose) {
            revert InvalidExpiry();
        }
        uint64 offerId = _reserveOffer(ticketId, listingId, lastOfferId, buyer, expiresAt);
        Ticket storage ticket = tickets[ticketId];
        (bytes32 nonce,, bool revoked) = standbyAuthorization(ticket.tierId, buyer, orderRef);
        if (revoked) revert StandbyRevokedByBuyer();
        (address seller, uint256 amount, uint64 version) = _handoff(ticketId, ticket, buyer);
        emit TicketResold(ticketId, offerId, seller, buyer, amount, version);
        emit StandbyFilled(ticketId, offerId, orderRef, buyer);
        _relayPayment(buyer, seller, amount, nonce, authorization);
    }

    function acceptOffer(uint256 ticketId, uint64 offerId) external nonReentrant whenActive {
        (Ticket storage ticket,) = _offerFor(ticketId, offerId, msg.sender);
        (address seller, uint256 amount, uint64 version) = _handoff(ticketId, ticket, msg.sender);
        emit TicketResold(ticketId, offerId, seller, msg.sender, amount, version);
        _pullPayment(seller, amount);
    }

    function resaleAuthorization(uint256 ticketId, uint64 offerId, address buyer)
        external view whenActive returns (bytes32 nonce, uint256 amount, address seller, uint64 expiresAt)
    {
        (Ticket storage ticket, Offer memory offer) = _offerFor(ticketId, offerId, buyer);
        amount = tiers[ticket.tierId].price;
        seller = ticket.holder;
        nonce = _authorizationNonce(ticketId, ticket.listingId, offerId, buyer, seller, amount);
        expiresAt = offer.expiresAt;
    }

    function acceptOfferWithAuthorization(
        uint256 ticketId, uint64 offerId, address buyer, PaymentAuthorization calldata authorization
    ) external nonReentrant whenActive {
        (Ticket storage ticket, Offer memory offer) = _offerFor(ticketId, offerId, buyer);
        if (authorization.validBefore > offer.expiresAt || authorization.validAfter >= authorization.validBefore) {
            revert InvalidExpiry();
        }
        uint64 listingId = ticket.listingId;
        (address seller, uint256 amount, uint64 version) = _handoff(ticketId, ticket, buyer);
        bytes32 nonce = _authorizationNonce(ticketId, listingId, offerId, buyer, seller, amount);
        emit TicketResold(ticketId, offerId, seller, buyer, amount, version);
        _relayPayment(buyer, seller, amount, nonce, authorization);
    }

    function _relayPayment(
        address buyer, address seller, uint256 amount, bytes32 nonce, PaymentAuthorization calldata authorization
    ) private {
        _receiveAuthorizedPayment(buyer, amount, nonce, authorization);
        _pay(seller, amount);
    }

    function _receiveAuthorizedPayment(
        address buyer,
        uint256 amount,
        bytes32 nonce,
        PaymentAuthorization calldata authorization
    ) private {
        uint256 balanceBefore = paymentToken.balanceOf(address(this));
        IReceiveWithAuthorization(address(paymentToken))
            .receiveWithAuthorization(
                buyer,
                address(this),
                amount,
                authorization.validAfter,
                authorization.validBefore,
                nonce,
                authorization.v,
                authorization.r,
                authorization.s
            );
        _requireReceived(address(this), balanceBefore, amount);
    }

    function _pullPayment(address payee, uint256 amount) private {
        uint256 balanceBefore = paymentToken.balanceOf(payee);
        paymentToken.safeTransferFrom(msg.sender, payee, amount);
        _requireReceived(payee, balanceBefore, amount);
    }

    function _pay(address payee, uint256 amount) private {
        uint256 balanceBefore = paymentToken.balanceOf(address(this));
        uint256 payeeBefore = paymentToken.balanceOf(payee);
        if (balanceBefore < amount) revert IncorrectPayment();
        paymentToken.safeTransfer(payee, amount);
        if (paymentToken.balanceOf(address(this)) != balanceBefore - amount) revert IncorrectPayment();
        _requireReceived(payee, payeeBefore, amount);
    }

    function _requireReceived(address payee, uint256 balanceBefore, uint256 amount) private view {
        uint256 balanceAfter = paymentToken.balanceOf(payee);
        if (balanceAfter < balanceBefore || balanceAfter - balanceBefore != amount) revert IncorrectPayment();
    }

    /// @notice Anyone can release the accounted escrow to its fixed recipients once cancellation closes.
    function releaseProceeds() external nonReentrant whenActive {
        if (block.timestamp < checkInOpen) revert ReleaseTooEarly();
        uint256 amount = refundableAmount;
        if (amount == 0) revert NoProceeds();

        uint256 primaryAmount = primaryProceeds;
        uint256 fee = Math.mulDiv(primaryAmount, serviceFeeBps, 10_000);
        refundableAmount = 0;
        primaryProceeds = 0;
        emit EscrowReleased(treasury, serviceFeeRecipient, primaryAmount, amount - primaryAmount, fee);

        if (fee != 0) _pay(serviceFeeRecipient, fee);
        _pay(treasury, amount - fee);
    }

    function cancelEvent() external nonReentrant whenActive {
        if (msg.sender != organizer) revert Unauthorized();
        if (block.timestamp >= checkInOpen) revert CancellationClosed();
        cancelled = true;
        primaryProceeds = 0;
        emit EventCancelled(treasury, refundableAmount);
        if (nextTicketId > 1) emit BatchMetadataUpdate(1, nextTicketId - 1);
    }

    function claimRefund(uint256 ticketId) external nonReentrant {
        Ticket storage ticket = _ticket(ticketId);
        if (msg.sender != ticket.holder) revert Unauthorized();
        if (!cancelled || refundClaimed[ticketId]) revert RefundUnavailable();
        refundClaimed[ticketId] = true;
        uint256 amount = tiers[ticket.tierId].price;
        refundableAmount -= amount;
        --ownedBalance[msg.sender];
        if (ticket.listed) {
            ticket.listed = false;
            _clearOffer(ticketId, ticket.tierId);
        }
        emit Transfer(msg.sender, address(0), ticketId);
        emit TicketRefunded(ticketId, ticket.tierId, msg.sender, amount);
        _pay(msg.sender, amount);
    }

    function _offerFor(uint256 ticketId, uint64 offerId, address buyer)
        private view returns (Ticket storage ticket, Offer memory offer)
    {
        if (block.timestamp >= resaleClose) revert ResaleClosed();
        ticket = _ticket(ticketId);
        offer = offers[ticketId];
        if (!ticket.listed || offer.id != offerId || !_isActive(offer)) revert OfferUnavailable();
        if (buyer != offer.buyer) revert Unauthorized();
    }

    function _handoff(uint256 ticketId, Ticket storage ticket, address buyer)
        private returns (address seller, uint256 amount, uint64 version)
    {
        seller = ticket.holder;
        amount = tiers[ticket.tierId].price;
        _clearOffer(ticketId, ticket.tierId);
        ticket.holder = buyer;
        --ownedBalance[seller];
        ++ownedBalance[buyer];
        ++standbyEpoch[ticket.tierId][buyer];
        ticket.listed = false;
        version = ++ticket.ownershipVersion;
        emit Transfer(seller, buyer, ticketId);
    }

    function _authorizationNonce(
        uint256 ticketId, uint64 listingId, uint64 offerId, address buyer, address seller, uint256 amount
    ) private view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), ticketId, listingId, offerId, buyer, seller, amount));
    }

    function checkIn(
        uint256 ticketId,
        uint64 version,
        address holder,
        uint64 gateEpoch,
        uint64 deadline,
        bytes calldata signature
    ) external whenActive {
        Gate memory gate = gates[msg.sender];
        if (!gate.enabled) revert Unauthorized();
        if (block.timestamp < checkInOpen || block.timestamp >= checkInClose) revert CheckInClosed();
        Ticket storage ticket = _ticket(ticketId);
        if (ticket.checkedIn) revert AlreadyCheckedIn();
        if (
            version != ticket.ownershipVersion || holder != ticket.holder || gateEpoch != gate.epoch
                || deadline <= block.timestamp || deadline > checkInClose
        ) revert InvalidCheckInPermit();

        bytes32 digest = checkInDigest(ticketId, version, holder, msg.sender, gateEpoch, deadline);
        if (!_isValidHolderSignature(holder, digest, signature)) revert InvalidCheckInPermit();

        ticket.checkedIn = true;
        if (ticket.listed) {
            ticket.listed = false;
            _clearOffer(ticketId, ticket.tierId);
        }
        emit TicketCheckedIn(ticketId, holder, msg.sender, version);
        emit MetadataUpdate(ticketId);
    }

    function _isValidHolderSignature(address holder, bytes32 digest, bytes calldata signature)
        private
        view
        returns (bool)
    {
        // The OpenZeppelin 5.4 SignatureChecker dependency uses a Cancun opcode.
        if (holder.code.length == 0) {
            (address signer, ECDSA.RecoverError recoverError,) = ECDSA.tryRecover(digest, signature);
            return recoverError == ECDSA.RecoverError.NoError && signer == holder;
        }
        (bool success, bytes memory result) =
            holder.staticcall(abi.encodeCall(IERC1271.isValidSignature, (digest, signature)));
        return
            success && result.length >= 32
                && abi.decode(result, (bytes32)) == bytes32(IERC1271.isValidSignature.selector);
    }

    function checkInDigest(
        uint256 ticketId,
        uint64 version,
        address holder,
        address gate,
        uint64 gateEpoch,
        uint64 deadline
    ) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(abi.encode(CHECK_IN_TYPEHASH, ticketId, version, holder, gate, gateEpoch, deadline))
        );
    }

    function _tier(uint256 tierId) private view returns (Tier storage tier) {
        tier = tiers[tierId];
        if (tier.capacity == 0) revert InvalidTier();
    }

    function _ticket(uint256 ticketId) private view returns (Ticket storage ticket) {
        ticket = tickets[ticketId];
        if (ticket.holder == address(0)) revert InvalidTicket();
    }

    function _liveTicket(uint256 tokenId) private view returns (Ticket storage ticket) {
        ticket = _ticket(tokenId);
        if (refundClaimed[tokenId]) revert InvalidTicket();
    }

    function _validateName(string memory value, uint256 maxLength) private pure {
        bytes memory label = bytes(value);
        if (label.length == 0 || label.length > maxLength) revert InvalidConfiguration();
        for (uint256 i; i < label.length; ++i) {
            if (label[i] < 0x20) revert InvalidConfiguration();
        }
    }

    function _isActive(Offer memory offer) private view returns (bool) {
        return !cancelled && offer.buyer != address(0) && block.timestamp < offer.expiresAt;
    }

    function _clearOffer(uint256 ticketId, uint256 tierId) private {
        Offer memory offer = offers[ticketId];
        if (offer.buyer == address(0)) return;
        OfferReference memory offerRef = buyerOffers[tierId][offer.buyer];
        if (offerRef.ticketId == ticketId && offerRef.offerId == offer.id) {
            delete buyerOffers[tierId][offer.buyer];
        }
        delete offers[ticketId];
    }

    function _setQueueOperator(address operator) private {
        if (operator == address(0) || gates[operator].enabled) revert InvalidAddress();
        emit QueueOperatorChanged(queueOperator, operator);
        queueOperator = operator;
    }

    function _setGate(address gate, bool enabled) private {
        if (gate == address(0) || gate == queueOperator) revert InvalidAddress();
        Gate storage entry = gates[gate];
        if (entry.enabled == enabled) return;
        ++entry.epoch;
        entry.enabled = enabled;
        emit GateChanged(gate, entry.epoch, enabled);
    }
}
