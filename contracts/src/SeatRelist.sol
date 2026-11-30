// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IReceiveWithAuthorization {
    function receiveWithAuthorization(
        address from, address to, uint256 value, uint256 validAfter, uint256 validBefore,
        bytes32 nonce, uint8 v, bytes32 r, bytes32 s
    ) external;
}

/// @notice One event and its ticket categories. All prices use the payment token's base units.
contract SeatRelist is EIP712, ReentrancyGuard {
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
    }

    struct TierConfig {
        uint256 price;
        uint32 capacity;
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
    uint256 public constant productVersion = 4;
    uint256 public constant MAX_IMPORT_SIZE = 50;

    address public queueOperator;
    uint256 public nextTicketId = 1;
    bool public cancelled;
    uint256 public refundableAmount;
    mapping(uint256 ticketId => bool) public refundClaimed;
    mapping(address buyer => mapping(bytes32 purchaseId => uint256 ticketId)) public primaryPurchaseTicket;
    mapping(address gate => Gate) public gates;
    mapping(bytes32 batch => bool) public importIssued;

    mapping(uint256 tierId => Tier) private tiers;
    mapping(uint256 ticketId => Ticket) private tickets;
    mapping(uint256 ticketId => Offer) private offers;
    mapping(uint256 tierId => mapping(address buyer => OfferReference)) private buyerOffers;
    mapping(uint256 tierId => mapping(address buyer => uint256)) private standbyEpoch;
    mapping(bytes32 nonce => bool) private revokedStandby;

    constructor(EventConfig memory config, TierConfig[] memory categories, address[] memory initialGates)
        EIP712("SeatRelist", "1")
    {
        if (
            config.paymentToken.code.length == 0 || config.organizer == address(0) || config.treasury == address(0)
                || categories.length == 0 || config.saleClose <= block.timestamp
                || config.saleClose > config.resaleClose || config.resaleClose > config.checkInOpen
                || config.checkInOpen >= config.checkInClose || config.maxOfferDuration == 0
        ) revert InvalidConfiguration();

        paymentToken = IERC20(config.paymentToken);
        organizer = config.organizer;
        treasury = config.treasury;
        saleClose = config.saleClose;
        resaleClose = config.resaleClose;
        checkInOpen = config.checkInOpen;
        checkInClose = config.checkInClose;
        maxOfferDuration = config.maxOfferDuration;
        tierCount = categories.length;

        for (uint256 index; index < categories.length; ++index) {
            TierConfig memory category = categories[index];
            if (category.price == 0 || category.capacity == 0) revert InvalidConfiguration();
            tiers[index + 1] = Tier(category.price, category.capacity, 0);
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

    function getTicket(uint256 ticketId) external view returns (Ticket memory) {
        return _ticket(ticketId);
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

    function buyPrimary(uint256 tierId, bytes32 purchaseId) external nonReentrant whenActive returns (uint256 ticketId) {
        if (block.timestamp >= saleClose) revert PrimarySaleClosed();
        if (msg.sender == treasury) revert InvalidAddress();
        if (purchaseId == bytes32(0)) revert InvalidPurchaseId();
        uint256 previousTicket = primaryPurchaseTicket[msg.sender][purchaseId];
        if (previousTicket != 0) revert PurchaseAlreadySettled(previousTicket);

        ticketId = _issueTicket(tierId, msg.sender);
        primaryPurchaseTicket[msg.sender][purchaseId] = ticketId;

        uint256 price = tiers[tierId].price;
        paymentToken.safeTransferFrom(msg.sender, treasury, price);
        emit PrimaryPurchased(purchaseId, ticketId, tierId, msg.sender, price);
    }

    /// @notice Replace tickets sold outside SeatRelist. The organizer must void the originals.
    function importTickets(ImportedTicket[] calldata rows) external whenActive {
        if (msg.sender != organizer) revert Unauthorized();
        if (block.timestamp >= saleClose) revert PrimarySaleClosed();
        if (rows.length == 0 || rows.length > MAX_IMPORT_SIZE) revert InvalidImportSize();
        bytes32 batch = keccak256(abi.encode(rows));
        if (importIssued[batch]) revert ImportAlreadyIssued();
        importIssued[batch] = true;

        for (uint256 i; i < rows.length; ++i) {
            ImportedTicket calldata row = rows[i];
            if (row.holder == address(0) || row.holder == treasury) revert InvalidAddress();
            uint256 ticketId = _issueTicket(row.tierId, row.holder);
            emit TicketImported(ticketId, row.tierId, row.holder);
        }
    }

    function _issueTicket(uint256 tierId, address holder) private returns (uint256 ticketId) {
        Tier storage tier = _tier(tierId);
        if (tier.sold == tier.capacity) revert SoldOut();
        ++tier.sold;
        ticketId = nextTicketId++;
        tickets[ticketId] = Ticket(holder, 1, 0, 0, tierId, false, false);
        ++standbyEpoch[tierId][holder];
        refundableAmount += tier.price;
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
        if (buyer == address(0) || buyer == ticket.holder) revert InvalidAddress();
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

    function revokeStandby(uint256 tierId, bytes32 orderRef, bytes32 expectedNonce) external {
        (bytes32 nonce,, bool revoked) = standbyAuthorization(tierId, msg.sender, orderRef);
        if (nonce != expectedNonce || revoked) return;
        revokedStandby[nonce] = true;
        emit StandbyRevoked(tierId, msg.sender, expectedNonce);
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
        _relayPayment(buyer, seller, amount, nonce, authorization);
        emit TicketResold(ticketId, offerId, seller, buyer, amount, version);
        emit StandbyFilled(ticketId, offerId, orderRef, buyer);
    }

    function acceptOffer(uint256 ticketId, uint64 offerId) external nonReentrant whenActive {
        (Ticket storage ticket,) = _offerFor(ticketId, offerId, msg.sender);
        (address seller, uint256 amount, uint64 version) = _handoff(ticketId, ticket, msg.sender);
        paymentToken.safeTransferFrom(msg.sender, seller, amount);
        emit TicketResold(ticketId, offerId, seller, msg.sender, amount, version);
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
        _relayPayment(buyer, seller, amount, nonce, authorization);
        emit TicketResold(ticketId, offerId, seller, buyer, amount, version);
    }

    function _relayPayment(
        address buyer, address seller, uint256 amount, bytes32 nonce, PaymentAuthorization calldata authorization
    ) private {
        IReceiveWithAuthorization(address(paymentToken)).receiveWithAuthorization(
            buyer, address(this), amount, authorization.validAfter, authorization.validBefore, nonce,
            authorization.v, authorization.r, authorization.s
        );
        paymentToken.safeTransfer(seller, amount);
    }

    function cancelEvent() external nonReentrant whenActive {
        if (msg.sender != organizer) revert Unauthorized();
        if (block.timestamp >= checkInOpen) revert CancellationClosed();
        cancelled = true;
        uint256 amount = refundableAmount;
        if (amount != 0) paymentToken.safeTransferFrom(treasury, address(this), amount);
        emit EventCancelled(treasury, amount);
    }

    function claimRefund(uint256 ticketId) external nonReentrant {
        Ticket storage ticket = _ticket(ticketId);
        if (msg.sender != ticket.holder) revert Unauthorized();
        if (!cancelled || refundClaimed[ticketId]) revert RefundUnavailable();
        refundClaimed[ticketId] = true;
        uint256 amount = tiers[ticket.tierId].price;
        refundableAmount -= amount;
        paymentToken.safeTransfer(msg.sender, amount);
        emit TicketRefunded(ticketId, ticket.tierId, msg.sender, amount);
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
        ++standbyEpoch[ticket.tierId][buyer];
        ticket.listed = false;
        version = ++ticket.ownershipVersion;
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
        (address signer, ECDSA.RecoverError recoverError,) = ECDSA.tryRecover(digest, signature);
        if (recoverError != ECDSA.RecoverError.NoError || signer != holder) revert InvalidCheckInPermit();

        ticket.checkedIn = true;
        if (ticket.listed) {
            ticket.listed = false;
            _clearOffer(ticketId, ticket.tierId);
        }
        emit TicketCheckedIn(ticketId, holder, msg.sender, version);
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
