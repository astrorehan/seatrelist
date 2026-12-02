// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {IERC4906} from "@openzeppelin/contracts/interfaces/IERC4906.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC5192, SeatRelist} from "../src/SeatRelist.sol";
import {MockUSD8} from "./MockUSD8.sol";

contract PermitWallet is IERC1271 {
    bytes32 public approvedDigest;

    function approveDigest(bytes32 digest) external {
        approvedDigest = digest;
    }

    function isValidSignature(bytes32 digest, bytes calldata signature) external view returns (bytes4) {
        if (digest == approvedDigest && keccak256(signature) == keccak256(hex"cafe")) {
            return this.isValidSignature.selector;
        }
        return 0xffffffff;
    }
}

contract SeatRelistTest is Test {
    uint256 private constant PRICE = 2_000_000;
    uint64 private constant START = 10_000;
    uint64 private constant SALE_CLOSE = START + 100;
    uint64 private constant RESALE_CLOSE = START + 200;
    uint64 private constant GATE_OPEN = START + 220;
    uint64 private constant GATE_CLOSE = START + 500;
    uint16 private constant FEE_BPS = 100;
    string private constant EVENT_NAME = unicode'Harbor "Cup" \\ Café';
    string private constant GENERAL_NAME = 'General "Floor"';
    bytes32 private constant RECEIVE_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );
    uint64 private constant OFFER_DURATION = 60;

    MockUSD8 private token;
    SeatRelist private relay;
    address private organizer = makeAddr("organizer");
    address private treasury = makeAddr("treasury");
    address private feeRecipient = makeAddr("feeRecipient");
    address private queue = makeAddr("queue");
    address private gate = makeAddr("gate");
    address private secondGate = makeAddr("gate2");
    address private alice;
    uint256 private aliceKey;
    address private bob = makeAddr("bob");
    address private carol;
    uint256 private carolKey;

    function setUp() public {
        vm.warp(START);
        (alice, aliceKey) = makeAddrAndKey("alice");
        (carol, carolKey) = makeAddrAndKey("carol");
        token = new MockUSD8();
        relay = _deploy();
        token.mint(alice, 100e6);
        token.mint(bob, 100e6);
        token.mint(carol, 100e6);
    }

    function testPrimaryPurchaseAndDirectResale() public {
        uint256 ticket = _listedGeneral();
        assertEq(token.balanceOf(address(relay)), PRICE);
        assertEq(token.balanceOf(treasury), 0);
        _reserve(ticket, 1, 0, bob, START + 15);

        vm.prank(alice);
        vm.expectRevert(SeatRelist.ActiveOfferExists.selector);
        relay.withdrawListing(ticket, 1);

        vm.warp(START + OFFER_DURATION);
        vm.prank(bob);
        vm.expectRevert(SeatRelist.OfferUnavailable.selector);
        relay.acceptOffer(ticket, 1);
        assertEq(token.balanceOf(bob), 100e6);
        _reserve(ticket, 1, 1, carol, START + OFFER_DURATION + 1);

        vm.prank(bob);
        vm.expectRevert(SeatRelist.Unauthorized.selector);
        relay.acceptOffer(ticket, 2);
        vm.prank(carol);
        token.approve(address(relay), PRICE);
        vm.expectEmit(address(relay));
        emit IERC721.Transfer(alice, carol, ticket);
        vm.prank(carol);
        relay.acceptOffer(ticket, 2);

        SeatRelist.Ticket memory afterSale = relay.getTicket(ticket);
        assertEq(afterSale.holder, carol);
        assertEq(afterSale.ownershipVersion, 2);
        assertFalse(afterSale.listed);
        assertEq(token.balanceOf(alice), 100e6);
        assertEq(token.balanceOf(carol), 100e6 - PRICE);
        assertEq(token.balanceOf(treasury), 0);
        assertEq(token.balanceOf(feeRecipient), 0);
        assertEq(token.balanceOf(address(relay)), PRICE);
        assertEq(relay.ownerOf(ticket), carol);
        assertEq(relay.balanceOf(alice), 0);
        assertEq(relay.balanceOf(carol), 1);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.OfferUnavailable.selector);
        relay.acceptOffer(ticket, 2);
    }

    function testImportSharesCapacityAndSupportsResaleAndCheckIn() public {
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](2);
        rows[0] = SeatRelist.ImportedTicket(alice, 1);
        rows[1] = SeatRelist.ImportedTicket(bob, 2);
        _fundImport(5_000_000);
        vm.expectEmit(address(relay));
        emit IERC721.Transfer(address(0), alice, 1);
        vm.expectEmit(address(relay));
        emit IERC5192.Locked(1);
        vm.expectEmit(address(relay));
        emit IERC721.Transfer(address(0), bob, 2);
        vm.prank(organizer);
        relay.importTickets(rows);
        assertEq(relay.getTier(1).sold, 1);
        assertEq(relay.getTier(2).sold, 1);
        assertEq(relay.ownerOf(2), bob);
        assertEq(token.balanceOf(treasury), 0);
        assertEq(token.balanceOf(address(relay)), 5_000_000);
        assertEq(relay.refundableAmount(), 5_000_000);
        assertEq(relay.primaryProceeds(), 0);

        vm.prank(organizer);
        vm.expectRevert(SeatRelist.ImportAlreadyIssued.selector);
        relay.importTickets(rows);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.SoldOut.selector);
        relay.buyPrimary(1, keccak256("sold out"));

        vm.prank(alice);
        relay.listForResale(1);
        _reserve(1, 1, 0, carol, START + 15);
        vm.startPrank(carol);
        token.approve(address(relay), PRICE);
        relay.acceptOffer(1, 1);
        vm.stopPrank();

        vm.warp(GATE_OPEN);
        uint64 deadline = GATE_OPEN + 10;
        bytes memory signature = _permit(relay, 1, 2, carol, gate, 1, deadline, carolKey);
        vm.prank(gate);
        relay.checkIn(1, 2, carol, 1, deadline, signature);
        assertTrue(relay.getTicket(1).checkedIn);
    }

    function testImportFailsAtomicallyWhenPaidSalesFillCategory() public {
        _buy(alice, 1, keccak256("paid"));
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](2);
        rows[0] = SeatRelist.ImportedTicket(bob, 2);
        rows[1] = SeatRelist.ImportedTicket(carol, 1);
        _fundImport(5_000_000);
        vm.prank(organizer);
        vm.expectRevert(SeatRelist.SoldOut.selector);
        relay.importTickets(rows);
        assertEq(relay.getTier(2).sold, 0);
        assertEq(relay.refundableAmount(), PRICE);
        assertEq(token.balanceOf(address(relay)), PRICE);
        assertEq(token.balanceOf(organizer), 5_000_000);
        assertEq(relay.balanceOf(bob), 0);
        assertEq(relay.nextTicketId(), 2);
        assertFalse(relay.importIssued(keccak256(abi.encode(rows))));
    }

    function testImportRequiresOrganizerAndValidRowsWhileSalesAreOpen() public {
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](1);
        rows[0] = SeatRelist.ImportedTicket(alice, 1);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.Unauthorized.selector);
        relay.importTickets(rows);
        vm.startPrank(organizer);
        vm.expectRevert(SeatRelist.InvalidImportSize.selector);
        relay.importTickets(new SeatRelist.ImportedTicket[](0));
        vm.expectRevert(SeatRelist.InvalidImportSize.selector);
        relay.importTickets(new SeatRelist.ImportedTicket[](51));
        rows[0].holder = address(0);
        vm.expectRevert(SeatRelist.InvalidAddress.selector);
        relay.importTickets(rows);
        rows[0].holder = treasury;
        vm.expectRevert(SeatRelist.InvalidAddress.selector);
        relay.importTickets(rows);
        rows[0] = SeatRelist.ImportedTicket(alice, 3);
        vm.expectRevert(SeatRelist.InvalidTier.selector);
        relay.importTickets(rows);
        rows[0].tierId = 1;
        vm.warp(SALE_CLOSE);
        vm.expectRevert(SeatRelist.PrimarySaleClosed.selector);
        relay.importTickets(rows);
        vm.stopPrank();
    }

    function testImportedFaceValueIsFundedAtIssueAndRefundableWithoutTreasury() public {
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](1);
        rows[0] = SeatRelist.ImportedTicket(alice, 1);
        vm.prank(organizer);
        vm.expectRevert();
        relay.importTickets(rows);
        assertFalse(relay.importIssued(keccak256(abi.encode(rows))));
        assertEq(relay.nextTicketId(), 1);
        assertEq(relay.refundableAmount(), 0);
        _fundImport(PRICE);
        vm.startPrank(organizer);
        relay.importTickets(rows);
        relay.cancelEvent();
        vm.expectRevert(SeatRelist.EventIsCancelled.selector);
        relay.importTickets(rows);
        vm.stopPrank();
        vm.startPrank(alice);
        relay.claimRefund(1);
        vm.expectRevert(SeatRelist.RefundUnavailable.selector);
        relay.claimRefund(1);
        vm.stopPrank();
        assertEq(token.balanceOf(alice), 100e6 + PRICE);
        assertEq(relay.refundableAmount(), 0);
        assertEq(token.balanceOf(address(relay)), 0);
        assertEq(token.allowance(treasury, address(relay)), 0);
        assertEq(token.balanceOf(treasury), 0);
    }

    function testRevertedFundingLeavesOwnershipAndOfferIntact() public {
        uint256 ticket = _listedGeneral();
        _reserve(ticket, 1, 0, carol, START + 15);
        vm.prank(carol);
        vm.expectRevert();
        relay.acceptOffer(ticket, 1);

        SeatRelist.Ticket memory state = relay.getTicket(ticket);
        (SeatRelist.Offer memory offer, bool active) = relay.getOffer(ticket);
        assertEq(state.holder, alice);
        assertEq(state.ownershipVersion, 1);
        assertTrue(state.listed);
        assertTrue(active);
        assertEq(offer.buyer, carol);
        assertEq(token.balanceOf(alice), 100e6 - PRICE);
        assertEq(token.balanceOf(carol), 100e6);
    }

    function testCancellationUsesEscrowAndRefundsCurrentHolderOnce() public {
        uint256 ticket = _listedGeneral();
        _reserve(ticket, 1, 0, carol, START + 15);
        vm.startPrank(carol);
        token.approve(address(relay), PRICE);
        relay.acceptOffer(ticket, 1);
        vm.stopPrank();

        vm.warp(GATE_CLOSE - 1);
        vm.expectRevert(SeatRelist.Unauthorized.selector);
        vm.prank(queue);
        relay.cancelEvent();
        vm.expectEmit(address(relay));
        emit SeatRelist.EventCancelled(treasury, PRICE);
        vm.expectEmit(address(relay));
        emit IERC4906.BatchMetadataUpdate(1, 1);
        vm.prank(organizer);
        relay.cancelEvent();
        assertTrue(relay.cancelled());
        assertEq(token.balanceOf(address(relay)), PRICE);
        assertEq(relay.primaryProceeds(), 0);
        assertEq(relay.tokenURI(ticket), _expectedGeneralURI("Cancelled"));
        vm.warp(GATE_CLOSE);
        vm.expectRevert(SeatRelist.EventIsCancelled.selector);
        relay.releaseProceeds();

        vm.deal(carol, 0);
        vm.expectEmit(address(relay));
        emit IERC721.Transfer(carol, address(0), ticket);
        vm.expectEmit(address(relay));
        emit SeatRelist.TicketRefunded(ticket, 1, carol, PRICE);
        vm.prank(alice);
        relay.claimRefund(ticket);
        assertEq(token.balanceOf(carol), 100e6);
        assertEq(token.balanceOf(alice), 100e6);
        assertEq(carol.balance, 0);
        assertEq(relay.refundableAmount(), 0);
        assertEq(token.balanceOf(address(relay)), 0);
        assertEq(token.balanceOf(feeRecipient), 0);
        assertEq(relay.balanceOf(carol), 0);
        assertEq(relay.getTicket(ticket).holder, carol);
        assertTrue(relay.refundClaimed(ticket));
        _expectMissingToken(ticket);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.RefundUnavailable.selector);
        relay.claimRefund(ticket);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.EventIsCancelled.selector);
        relay.listForResale(ticket);
    }

    function testOrganizerCannotCancelAtCheckInCloseEvenWithNoAdmissions() public {
        vm.warp(GATE_CLOSE);
        assertFalse(relay.hasAdmissions());
        vm.prank(organizer);
        vm.expectRevert(SeatRelist.CancellationClosed.selector);
        relay.cancelEvent();
    }

    function testAdmissionClosesCancellationWhileEscrowStillWaitsForCheckInClose() public {
        uint256 ticket = _buy(alice, 1, keccak256("admitted"));
        vm.warp(GATE_OPEN);
        bytes memory signature = _permit(relay, ticket, 1, alice, gate, 1, GATE_CLOSE, aliceKey);
        vm.prank(gate);
        relay.checkIn(ticket, 1, alice, 1, GATE_CLOSE, signature);
        assertTrue(relay.hasAdmissions());
        vm.prank(organizer);
        vm.expectRevert(SeatRelist.AttendeesAlreadyAdmitted.selector);
        relay.cancelEvent();
        vm.expectRevert(SeatRelist.ReleaseTooEarly.selector);
        relay.releaseProceeds();
        assertEq(relay.refundableAmount(), PRICE);
    }

    function testRefundCanBeRetriedAfterFailedPayment() public {
        uint256 ticket = _listedGeneral();
        vm.prank(organizer);
        relay.cancelEvent();
        vm.mockCallRevert(address(token), abi.encodeCall(IERC20.transfer, (alice, PRICE)), hex"");
        vm.prank(bob);
        vm.expectRevert();
        relay.claimRefund(ticket);
        assertFalse(relay.refundClaimed(ticket));
        assertTrue(relay.getTicket(ticket).listed);
        assertEq(relay.ownerOf(ticket), alice);
        assertEq(relay.balanceOf(alice), 1);
        assertEq(relay.refundableAmount(), PRICE);

        vm.clearMockedCalls();
        vm.prank(bob);
        relay.claimRefund(ticket);
        assertTrue(relay.refundClaimed(ticket));
        assertFalse(relay.getTicket(ticket).listed);
        assertEq(token.balanceOf(alice), 100e6);
        assertEq(token.balanceOf(bob), 100e6);
    }

    function testReleasePaysOnlyFixedRecipientsAtCancellationCutoff() public {
        _buy(alice, 1, keccak256("primary"));
        uint256 importBacking = 3_000_000;
        _fundImport(importBacking);
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](1);
        rows[0] = SeatRelist.ImportedTicket(bob, 2);
        vm.prank(organizer);
        relay.importTickets(rows);
        token.mint(address(relay), 345);

        vm.warp(GATE_CLOSE - 1);
        vm.prank(treasury);
        vm.expectRevert(SeatRelist.ReleaseTooEarly.selector);
        relay.releaseProceeds();
        assertEq(relay.refundableAmount(), PRICE + importBacking);
        assertEq(relay.primaryProceeds(), PRICE);

        vm.warp(GATE_CLOSE);
        uint256 fee = PRICE / 100;
        vm.expectEmit(address(relay));
        emit SeatRelist.EscrowReleased(treasury, feeRecipient, PRICE, importBacking, fee);
        vm.prank(carol);
        relay.releaseProceeds();
        assertEq(token.balanceOf(treasury), PRICE + importBacking - fee);
        assertEq(token.balanceOf(feeRecipient), fee);
        assertEq(token.balanceOf(carol), 100e6);
        assertEq(token.balanceOf(address(relay)), 345);
        assertEq(relay.refundableAmount(), 0);
        assertEq(relay.primaryProceeds(), 0);
        assertEq(relay.ownerOf(1), alice);
        assertEq(relay.ownerOf(2), bob);

        vm.expectRevert(SeatRelist.NoProceeds.selector);
        relay.releaseProceeds();
        vm.prank(alice);
        vm.expectRevert(SeatRelist.RefundUnavailable.selector);
        relay.claimRefund(1);
    }

    function testReleaseRestoresEscrowIfTreasuryPayoutFails() public {
        _buy(alice, 1, keccak256("primary"));
        vm.warp(GATE_CLOSE);
        uint256 fee = PRICE / 100;
        vm.mockCallRevert(address(token), abi.encodeCall(IERC20.transfer, (treasury, PRICE - fee)), hex"");
        vm.expectRevert();
        relay.releaseProceeds();

        assertEq(token.balanceOf(feeRecipient), 0);
        assertEq(token.balanceOf(address(relay)), PRICE);
        assertEq(relay.primaryProceeds(), PRICE);
        assertEq(relay.refundableAmount(), PRICE);
        vm.clearMockedCalls();
        relay.releaseProceeds();
        assertEq(token.balanceOf(feeRecipient), fee);
    }

    function testExactDepositsRequiredEvenWithSurplusBalance() public {
        token.mint(address(relay), PRICE);
        bytes32 purchaseId = keccak256("no payment");
        vm.mockCall(
            address(token), abi.encodeCall(IERC20.transferFrom, (alice, address(relay), PRICE)), abi.encode(true)
        );
        vm.prank(alice);
        vm.expectRevert(SeatRelist.IncorrectPayment.selector);
        relay.buyPrimary(1, purchaseId);
        assertEq(relay.primaryPurchaseTicket(alice, purchaseId), 0);
        assertEq(relay.refundableAmount(), 0);
        assertEq(relay.balanceOf(alice), 0);
        assertEq(token.balanceOf(address(relay)), PRICE);
    }

    function testFuzzFeeRoundsDownOnPrimaryOnly(uint256 paidSeed, uint256 importSeed, uint16 feeSeed) public {
        uint256 paid = bound(paidSeed, 1, type(uint256).max / 4);
        uint256 backing = bound(importSeed, 1, type(uint256).max / 4);
        uint16 bps = uint16(bound(feeSeed, 0, FEE_BPS));
        SeatRelist.EventConfig memory config = _config();
        config.serviceFeeBps = bps;
        config.serviceFeeRecipient = bps == 0 ? address(0) : feeRecipient;
        SeatRelist.TierConfig[] memory categories = new SeatRelist.TierConfig[](2);
        categories[0] = SeatRelist.TierConfig(paid, 1, GENERAL_NAME);
        categories[1] = SeatRelist.TierConfig(backing, 1, "Supporter");
        relay = new SeatRelist(config, categories, new address[](0));

        token.mint(alice, paid);
        _buy(alice, 1, keccak256("paid"));
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](1);
        rows[0] = SeatRelist.ImportedTicket(bob, 2);
        _fundImport(backing);
        vm.prank(organizer);
        relay.importTickets(rows);

        vm.warp(GATE_CLOSE);
        relay.releaseProceeds();
        uint256 expectedFee = paid / 10_000 * bps + (paid % 10_000) * bps / 10_000;
        assertEq(token.balanceOf(feeRecipient), expectedFee);
        assertEq(token.balanceOf(treasury), paid + backing - expectedFee);
        assertEq(token.balanceOf(address(relay)), 0);
    }

    function testConstructorValidatesFeeAndMetadata() public {
        SeatRelist.EventConfig memory config = _config();
        config.serviceFeeBps = FEE_BPS + 1;
        vm.expectRevert(SeatRelist.InvalidConfiguration.selector);
        _deploy(config);
        config.serviceFeeBps = FEE_BPS;
        config.serviceFeeRecipient = address(0);
        vm.expectRevert(SeatRelist.InvalidConfiguration.selector);
        _deploy(config);
        config.serviceFeeBps = 0;
        config.name = string(hex"1f");
        vm.expectRevert(SeatRelist.InvalidConfiguration.selector);
        _deploy(config);
    }

    function testLockedERC721ViewsAndMetadata() public {
        assertEq(relay.productVersion(), 6);
        assertTrue(relay.supportsInterface(0x01ffc9a7));
        assertTrue(relay.supportsInterface(0x80ac58cd));
        assertTrue(relay.supportsInterface(0x5b5e139f));
        assertTrue(relay.supportsInterface(0xb45a3c0e));
        assertTrue(relay.supportsInterface(0x49064906));
        assertFalse(relay.supportsInterface(0xffffffff));
        assertEq(relay.name(), EVENT_NAME);
        assertEq(relay.symbol(), "SEAT");
        assertEq(relay.categoryName(1), GENERAL_NAME);

        _expectMissingToken(1);
        vm.expectRevert(SeatRelist.InvalidAddress.selector);
        relay.balanceOf(address(0));
        vm.prank(alice);
        token.approve(address(relay), PRICE);
        vm.expectEmit(address(relay));
        emit IERC721.Transfer(address(0), alice, 1);
        vm.expectEmit(address(relay));
        emit IERC5192.Locked(1);
        vm.prank(alice);
        uint256 ticket = relay.buyPrimary(1, keccak256("mint"));
        assertTrue(relay.locked(ticket));
        assertEq(relay.ownerOf(ticket), alice);
        assertEq(relay.balanceOf(alice), 1);
        assertEq(relay.getApproved(ticket), address(0));
        assertFalse(relay.isApprovedForAll(alice, bob));
        assertEq(relay.tokenURI(ticket), _expectedGeneralURI("Issued"));

        vm.startPrank(alice);
        vm.expectRevert(SeatRelist.TicketLocked.selector);
        relay.approve(bob, ticket);
        vm.expectRevert(SeatRelist.TicketLocked.selector);
        relay.setApprovalForAll(bob, true);
        vm.expectRevert(SeatRelist.TicketLocked.selector);
        relay.transferFrom(alice, bob, ticket);
        vm.expectRevert(SeatRelist.TicketLocked.selector);
        relay.safeTransferFrom(alice, bob, ticket);
        vm.expectRevert(SeatRelist.TicketLocked.selector);
        relay.safeTransferFrom(alice, bob, ticket, hex"1122");
        vm.stopPrank();
        assertEq(relay.ownerOf(ticket), alice);
    }

    function testSponsoredPrimarySettlesInEscrowAndSharesPurchaseId() public {
        bytes32 purchaseId = keccak256("sponsored primary");
        (bytes32 nonce, uint256 amount) = relay.primaryAuthorization(1, carol, purchaseId);
        (bytes32 standbyBefore,,) = relay.standbyAuthorization(1, carol, purchaseId);
        SeatRelist.PaymentAuthorization memory signed = _signPayment(relay, nonce, amount, 0, SALE_CLOSE);
        vm.deal(carol, 0);
        vm.prank(bob);
        uint256 ticketId = relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);

        assertEq(relay.ownerOf(ticketId), carol);
        assertEq(relay.primaryPurchaseTicket(carol, purchaseId), ticketId);
        assertTrue(token.authorizationState(carol, nonce));
        assertEq(token.allowance(carol, address(relay)), 0);
        assertEq(token.balanceOf(carol), 100e6 - PRICE);
        assertEq(token.balanceOf(address(relay)), PRICE);
        assertEq(relay.primaryProceeds(), PRICE);
        assertEq(relay.refundableAmount(), PRICE);
        (bytes32 standbyAfter,,) = relay.standbyAuthorization(1, carol, purchaseId);
        assertNotEq(standbyAfter, standbyBefore);

        vm.expectRevert(abi.encodeWithSelector(SeatRelist.PurchaseAlreadySettled.selector, ticketId));
        relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(SeatRelist.PurchaseAlreadySettled.selector, ticketId));
        relay.buyPrimary(2, purchaseId);

        bytes32 directId = keccak256("direct first");
        uint256 directTicket = _buy(carol, 2, directId);
        (bytes32 directNonce, uint256 directAmount) = relay.primaryAuthorization(2, carol, directId);
        signed = _signPayment(relay, directNonce, directAmount, 0, SALE_CLOSE);
        vm.expectRevert(abi.encodeWithSelector(SeatRelist.PurchaseAlreadySettled.selector, directTicket));
        relay.buyPrimaryWithAuthorization(2, directId, carol, signed);
        assertFalse(token.authorizationState(carol, directNonce));
    }

    function testSponsoredPrimaryBindsSignedTerms() public {
        SeatRelist other = _deploy();
        bytes32 purchaseId = keccak256("bound");
        (bytes32 nonce, uint256 amount) = relay.primaryAuthorization(1, carol, purchaseId);
        assertEq(
            nonce,
            keccak256(
                abi.encode(
                    keccak256("SeatRelist.Primary"), block.chainid, address(relay), uint256(1), carol, purchaseId, PRICE
                )
            )
        );
        SeatRelist.PaymentAuthorization memory signed = _signPayment(relay, nonce, amount, 0, SALE_CLOSE);
        vm.expectRevert();
        other.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        vm.expectRevert();
        relay.buyPrimaryWithAuthorization(2, purchaseId, carol, signed);
        vm.expectRevert();
        relay.buyPrimaryWithAuthorization(1, purchaseId, alice, signed);
        vm.expectRevert();
        relay.buyPrimaryWithAuthorization(1, keccak256("wrong"), carol, signed);
        uint256 chainId = vm.getChainId();
        vm.chainId(chainId + 1);
        (bytes32 otherChainNonce,) = relay.primaryAuthorization(1, carol, purchaseId);
        assertNotEq(otherChainNonce, nonce);
        vm.expectRevert();
        relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        vm.chainId(chainId);
        assertFalse(token.authorizationState(carol, nonce));
        assertEq(relay.nextTicketId(), 1);
        assertEq(other.nextTicketId(), 1);
        assertEq(relay.refundableAmount(), 0);
        relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        assertEq(relay.ownerOf(1), carol);
    }

    function testSponsoredPrimaryRejectsUnavailableOrExpiredOrdersWithoutCharging() public {
        bytes32 purchaseId = keccak256("sale boundary");
        (bytes32 nonce, uint256 amount) = relay.primaryAuthorization(1, carol, purchaseId);
        SeatRelist.PaymentAuthorization memory signed = _signPayment(relay, nonce, amount, 0, SALE_CLOSE + 1);
        vm.expectRevert(SeatRelist.InvalidExpiry.selector);
        relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        signed = _signPayment(relay, nonce, amount, 0, START + 10);
        vm.warp(START + 10);
        vm.expectRevert();
        relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        assertFalse(token.authorizationState(carol, nonce));
        assertEq(relay.nextTicketId(), 1);
        assertEq(token.balanceOf(address(relay)), 0);

        _buy(alice, 1, keccak256("last seat"));
        signed = _signPayment(relay, nonce, amount, 0, SALE_CLOSE);
        vm.expectRevert(SeatRelist.SoldOut.selector);
        relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        vm.warp(SALE_CLOSE);
        vm.expectRevert(SeatRelist.PrimarySaleClosed.selector);
        relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        assertEq(token.balanceOf(carol), 100e6);
        assertFalse(token.authorizationState(carol, nonce));
    }

    function testSponsoredPrimaryCanRetryAfterInsufficientFunds() public {
        bytes32 purchaseId = keccak256("retry");
        (bytes32 nonce, uint256 amount) = relay.primaryAuthorization(1, carol, purchaseId);
        SeatRelist.PaymentAuthorization memory signed = _signPayment(relay, nonce, amount, 0, SALE_CLOSE);
        vm.prank(carol);
        token.transfer(bob, 100e6);
        vm.expectRevert();
        relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed);
        assertFalse(token.authorizationState(carol, nonce));
        assertEq(relay.primaryPurchaseTicket(carol, purchaseId), 0);
        assertEq(relay.getTier(1).sold, 0);
        assertEq(relay.refundableAmount(), 0);

        token.mint(carol, amount);
        assertEq(relay.buyPrimaryWithAuthorization(1, purchaseId, carol, signed), 1);
        assertTrue(token.authorizationState(carol, nonce));
        assertEq(relay.balanceOf(carol), 1);
        assertEq(token.balanceOf(address(relay)), amount);
    }

    function testCapAndPurchaseIdAndCategoryIsolation() public {
        uint256 ticket = _buy(alice, 1, keccak256("one"));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(SeatRelist.PurchaseAlreadySettled.selector, ticket));
        relay.buyPrimary(2, keccak256("one"));
        vm.prank(bob);
        vm.expectRevert(SeatRelist.SoldOut.selector);
        relay.buyPrimary(1, keccak256("two"));
        uint256 supporter = _buy(bob, 2, keccak256("two"));
        vm.prank(bob);
        vm.expectRevert(SeatRelist.TierStillAvailable.selector);
        relay.listForResale(supporter);

        vm.warp(SALE_CLOSE);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.PrimarySaleClosed.selector);
        relay.buyPrimary(2, keccak256("three"));
    }

    function testStaleListingAndActiveOfferPointer() public {
        uint256 first = _buy(alice, 2, keccak256("first"));
        uint256 second = _buy(alice, 2, keccak256("second"));
        vm.startPrank(alice);
        relay.listForResale(first);
        relay.listForResale(second);
        vm.stopPrank();

        _reserve(first, 1, 0, bob, START + 10);
        (uint64 bobEntry,) = relay.waitlistEntries(2, bob);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(SeatRelist.BuyerHasActiveOffer.selector, first));
        relay.updateWaitlist(2, true, bobEntry);

        // A buyer's expired reservation may be replaced on another ticket before the first listing is cleaned up.
        vm.warp(START + OFFER_DURATION);
        uint64 deadline = START + OFFER_DURATION + 1;
        _reserve(second, 1, 0, bob, deadline);
        vm.startPrank(alice);
        relay.withdrawListing(first, 1);
        relay.listForResale(first);
        vm.stopPrank();
        (uint256 activeTicket,) = relay.activeOfferFor(2, bob);
        assertEq(activeTicket, second);

        uint64 carolEntry = _join(2, carol);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.StaleListing.selector);
        relay.reserveNextOffer(first, 1, 1, carolEntry, deadline);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.StaleListing.selector);
        relay.reserveNextOffer(first, 2, 0, carolEntry, deadline);
        vm.prank(queue);
        relay.reserveNextOffer(first, 2, 1, carolEntry, deadline);
    }

    function testOfferAndGateTimeBoundaries() public {
        uint256 ticket = _listedGeneral();
        vm.warp(RESALE_CLOSE - 1);
        uint64 entry = _join(1, bob);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.InvalidExpiry.selector);
        relay.reserveNextOffer(ticket, 1, 0, entry, RESALE_CLOSE - 1);
        vm.prank(queue);
        relay.reserveNextOffer(ticket, 1, 0, entry, RESALE_CLOSE + 1);
        (SeatRelist.Offer memory offer,) = relay.getOffer(ticket);
        assertEq(offer.expiresAt, RESALE_CLOSE);
        vm.warp(RESALE_CLOSE);
        vm.prank(bob);
        vm.expectRevert(SeatRelist.ResaleClosed.selector);
        relay.acceptOffer(ticket, 1);

        bytes memory sig = _permit(relay, ticket, 1, alice, gate, 1, GATE_CLOSE, aliceKey);
        vm.warp(GATE_OPEN - 1);
        vm.prank(gate);
        vm.expectRevert(SeatRelist.CheckInClosed.selector);
        relay.checkIn(ticket, 1, alice, 1, GATE_CLOSE, sig);
        vm.warp(GATE_OPEN);
        vm.expectEmit(address(relay));
        emit IERC4906.MetadataUpdate(ticket);
        vm.prank(gate);
        relay.checkIn(ticket, 1, alice, 1, GATE_CLOSE, sig);
        assertTrue(relay.getTicket(ticket).checkedIn);
        assertEq(relay.tokenURI(ticket), _expectedGeneralURI("Checked in"));
    }

    function testCheckInAcceptsERC1271AndRejectsInvalidReturns() public {
        PermitWallet wallet = new PermitWallet();
        address holder = address(wallet);
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](1);
        rows[0] = SeatRelist.ImportedTicket(holder, 1);
        _fundImport(PRICE);
        vm.prank(organizer);
        relay.importTickets(rows);

        bytes32 digest = relay.checkInDigest(1, 1, holder, gate, 1, GATE_CLOSE);
        wallet.approveDigest(digest);
        bytes memory signature = hex"cafe";
        vm.warp(GATE_OPEN);
        vm.prank(secondGate);
        vm.expectRevert(SeatRelist.InvalidCheckInPermit.selector);
        relay.checkIn(1, 1, holder, 1, GATE_CLOSE, signature);
        vm.prank(gate);
        vm.expectRevert(SeatRelist.InvalidCheckInPermit.selector);
        relay.checkIn(1, 1, holder, 1, GATE_CLOSE, hex"acce");

        bytes memory callData = abi.encodeCall(IERC1271.isValidSignature, (digest, signature));
        vm.mockCallRevert(holder, callData, hex"");
        vm.prank(gate);
        vm.expectRevert(SeatRelist.InvalidCheckInPermit.selector);
        relay.checkIn(1, 1, holder, 1, GATE_CLOSE, signature);
        vm.clearMockedCalls();
        vm.mockCall(holder, callData, hex"16");
        vm.prank(gate);
        vm.expectRevert(SeatRelist.InvalidCheckInPermit.selector);
        relay.checkIn(1, 1, holder, 1, GATE_CLOSE, signature);
        vm.clearMockedCalls();
        assertFalse(relay.getTicket(1).checkedIn);
        vm.prank(gate);
        relay.checkIn(1, 1, holder, 1, GATE_CLOSE, signature);
        assertTrue(relay.getTicket(1).checkedIn);
        assertEq(relay.ownerOf(1), holder);
    }

    function testQueueOperatorCannotSkipFirstEligibleEntryOrShortenItsOffer() public {
        uint256 ticket = _listedGeneral();
        uint64 seller = _join(1, alice);
        _join(2, carol);
        uint64 first = _join(1, bob);
        uint64 second = _join(1, carol);

        vm.prank(queue);
        vm.expectRevert(SeatRelist.StaleWaitlistEntry.selector);
        relay.reserveNextOffer(ticket, 1, 0, second, START + 1);
        bytes32 order = keccak256("later entry");
        SeatRelist.PaymentAuthorization memory signed = _standby(1, order, RESALE_CLOSE);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.StaleWaitlistEntry.selector);
        relay.reserveNextStandbyOffer(ticket, 1, 0, second, START + 1, order, signed);
        vm.prank(queue);
        relay.reserveNextOffer(ticket, 1, 0, first, START + 1);
        (SeatRelist.Offer memory offer,) = relay.getOffer(ticket);
        assertEq(offer.buyer, bob);
        assertEq(offer.expiresAt, START + OFFER_DURATION);
        (uint64 sellerId, bool sellerWaiting) = relay.waitlistEntries(1, alice);
        assertEq(sellerId, seller);
        assertTrue(sellerWaiting);

        vm.warp(offer.expiresAt);
        assertGt(_join(1, bob), second);
        (uint64 next, address buyer) = relay.nextWaitlistBuyer(ticket);
        assertEq(next, second);
        assertEq(buyer, carol);
    }

    function testInvitationChangesKeepWaitingPriorityAndImportIsOrdered() public {
        uint256 ticket = _listedGeneral();
        uint64 older = _join(1, bob);
        vm.prank(organizer);
        relay.setWaitlistRestricted(true);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.InvitationRequired.selector);
        relay.updateWaitlist(1, true, 0);

        address other = makeAddr("imported");
        SeatRelist.Invitation[] memory rows = new SeatRelist.Invitation[](2);
        rows[0] = SeatRelist.Invitation(carol, keccak256("carol reference"));
        rows[1] = SeatRelist.Invitation(other, rows[0].referenceHash);
        vm.prank(organizer);
        vm.expectRevert(SeatRelist.AttendeeAlreadyInvited.selector);
        relay.importWaitlist(1, rows);
        assertFalse(relay.waitlistInvited(carol));

        rows[1].referenceHash = keccak256("other reference");
        vm.prank(organizer);
        relay.importWaitlist(1, rows);
        (uint64 carolId,) = relay.waitlistEntries(1, carol);
        (uint64 otherId,) = relay.waitlistEntries(1, other);
        assertLt(carolId, otherId);
        (uint64 next,) = relay.nextWaitlistBuyer(ticket);
        assertEq(next, carolId);

        vm.prank(organizer);
        relay.removeWaitlistInvitation(carol);
        (next,) = relay.nextWaitlistBuyer(ticket);
        assertEq(next, otherId);
        rows[1] = SeatRelist.Invitation(bob, bytes32(0));
        vm.prank(organizer);
        relay.importWaitlist(1, rows);
        (next,) = relay.nextWaitlistBuyer(ticket);
        assertEq(next, older);
        vm.prank(bob);
        relay.updateWaitlist(1, false, older);
        (next,) = relay.nextWaitlistBuyer(ticket);
        assertEq(next, carolId);
    }

    function testOperatorCannotBypassBuyerThroughTheirOwnListing() public {
        uint256 first = _buy(alice, 2, keccak256("first"));
        uint256 second = _buy(bob, 2, keccak256("second"));
        vm.prank(alice);
        relay.listForResale(first);
        vm.prank(bob);
        relay.listForResale(second);
        uint64 older = _join(2, alice);
        uint64 later = _join(2, carol);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.NoWaitlistBuyer.selector);
        relay.reserveNextOffer(first, 1, 0, later, START + 1);
        vm.prank(queue);
        relay.reserveNextOffer(second, 1, 0, older, START + 1);
        vm.prank(queue);
        relay.reserveNextOffer(first, 1, 0, later, START + 1);
        (SeatRelist.Offer memory offer,) = relay.getOffer(first);
        assertEq(offer.buyer, carol);
    }

    function testSponsoredJoinBindsEventWalletActionAndEntry() public {
        uint64 deadline = START + 15;
        bytes32 domain = keccak256(abi.encode(
            keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
            keccak256("SeatRelist"), keccak256("1"), block.chainid, address(relay)
        ));
        bytes32 data = keccak256(abi.encode(relay.WAITLIST_UPDATE_TYPEHASH(), 1, alice, true, 0, deadline));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(aliceKey, keccak256(abi.encodePacked("\x19\x01", domain, data)));
        bytes memory signature = abi.encodePacked(r, s, v);
        SeatRelist other = _deploy();
        vm.expectRevert(SeatRelist.InvalidWaitlistAuthorization.selector);
        other.updateWaitlistWithAuthorization(1, alice, true, 0, deadline, signature);
        vm.expectRevert(SeatRelist.InvalidWaitlistAuthorization.selector);
        relay.updateWaitlistWithAuthorization(1, bob, true, 0, deadline, signature);
        vm.expectRevert(SeatRelist.InvalidWaitlistAuthorization.selector);
        relay.updateWaitlistWithAuthorization(1, alice, false, 0, deadline, signature);

        vm.prank(queue);
        relay.updateWaitlistWithAuthorization(1, alice, true, 0, deadline, signature);
        (uint64 entry, bool waiting) = relay.waitlistEntries(1, alice);
        assertTrue(waiting);
        vm.prank(alice);
        relay.updateWaitlist(1, false, entry);
        vm.expectRevert(SeatRelist.StaleWaitlistEntry.selector);
        relay.updateWaitlistWithAuthorization(1, alice, true, 0, deadline, signature);
        vm.warp(deadline);
        vm.expectRevert(SeatRelist.InvalidWaitlistAuthorization.selector);
        relay.updateWaitlistWithAuthorization(1, alice, true, 0, deadline, signature);
    }

    function testCheckInBindsOwnerVersionGateContractAndEpoch() public {
        SeatRelist other = _deploy();
        uint256 ticket = _listedGeneral();
        _reserve(ticket, 1, 0, carol, START + 15);
        vm.startPrank(carol);
        token.approve(address(relay), PRICE);
        relay.acceptOffer(ticket, 1);
        token.approve(address(other), PRICE);
        other.buyPrimary(1, keccak256("other"));
        vm.stopPrank();
        bytes memory oldPermit = _permit(relay, ticket, 1, alice, gate, 1, GATE_CLOSE, aliceKey);
        bytes memory permit = _permit(relay, ticket, 2, carol, gate, 1, GATE_CLOSE, carolKey);
        bytes memory otherPermit = _permit(other, ticket, 1, carol, gate, 1, GATE_CLOSE, carolKey);

        vm.warp(GATE_OPEN);
        vm.prank(gate);
        vm.expectRevert(SeatRelist.InvalidCheckInPermit.selector);
        relay.checkIn(ticket, 1, alice, 1, GATE_CLOSE, oldPermit);
        vm.prank(secondGate);
        vm.expectRevert(SeatRelist.InvalidCheckInPermit.selector);
        relay.checkIn(ticket, 2, carol, 1, GATE_CLOSE, permit);
        vm.prank(gate);
        vm.expectRevert(SeatRelist.InvalidCheckInPermit.selector);
        relay.checkIn(ticket, 2, carol, 1, GATE_CLOSE, otherPermit);

        vm.prank(organizer);
        relay.setGate(gate, false);
        vm.prank(gate);
        vm.expectRevert(SeatRelist.Unauthorized.selector);
        relay.checkIn(ticket, 2, carol, 1, GATE_CLOSE, permit);
        vm.prank(organizer);
        relay.setGate(gate, true);
        vm.prank(gate);
        vm.expectRevert(SeatRelist.InvalidCheckInPermit.selector);
        relay.checkIn(ticket, 2, carol, 1, GATE_CLOSE, permit);

        bytes memory fresh = _permit(relay, ticket, 2, carol, gate, 3, GATE_CLOSE, carolKey);
        vm.prank(gate);
        relay.checkIn(ticket, 2, carol, 3, GATE_CLOSE, fresh);
        vm.prank(gate);
        vm.expectRevert(SeatRelist.AlreadyCheckedIn.selector);
        relay.checkIn(ticket, 2, carol, 3, GATE_CLOSE, fresh);
    }

    function testFuzzRepeatedResalesConserveFunds(uint8 rounds) public {
        uint256 ticket = _listedGeneral();
        address holder = alice;
        uint256 count = bound(rounds, 1, 24);
        for (uint64 i; i < count; ++i) {
            address buyer = holder == alice ? carol : alice;
            if (i != 0) {
                vm.prank(holder);
                relay.listForResale(ticket);
            }
            _reserve(ticket, i + 1, i, buyer, START + 15);
            vm.startPrank(buyer);
            token.approve(address(relay), PRICE);
            relay.acceptOffer(ticket, i + 1);
            vm.stopPrank();
            holder = buyer;
            assertEq(relay.getTicket(ticket).holder, holder);
            assertEq(relay.getTicket(ticket).ownershipVersion, i + 2);
            assertEq(token.balanceOf(address(relay)), PRICE);
            assertEq(token.balanceOf(treasury), 0);
            assertEq(token.balanceOf(feeRecipient), 0);
            assertEq(relay.ownerOf(ticket), holder);
            assertEq(relay.balanceOf(holder), 1);
            assertEq(relay.balanceOf(holder == alice ? carol : alice), 0);
            assertEq(token.balanceOf(alice) + token.balanceOf(carol), 200e6 - PRICE);
        }
    }

    function testStandbyFillsOnceAndInvalidatesOtherSignedOrdersForTheCategory() public {
        uint256 first = _buy(alice, 2, keccak256("first"));
        uint256 second = _buy(alice, 2, keccak256("second"));
        vm.startPrank(alice);
        relay.listForResale(first);
        relay.listForResale(second);
        vm.stopPrank();
        bytes32 order = keccak256("one standby ticket");
        bytes32 another = keccak256("another device");
        uint64 entry = _join(2, carol);
        SeatRelist.PaymentAuthorization memory signed = _standby(2, order, RESALE_CLOSE);
        SeatRelist.PaymentAuthorization memory otherSigned = _standby(2, another, RESALE_CLOSE);
        (bytes32 nonce, uint256 amount,) = relay.standbyAuthorization(2, carol, order);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.Unauthorized.selector);
        relay.reserveNextStandbyOffer(first, 1, 0, entry, START + 10, order, signed);

        vm.prank(queue);
        relay.reserveNextStandbyOffer(first, 1, 0, entry, START + 10, order, signed);
        assertTrue(token.authorizationState(carol, nonce));
        assertEq(relay.ownerOf(first), carol);
        assertEq(relay.balanceOf(alice), 1);
        assertEq(relay.balanceOf(carol), 1);
        assertEq(relay.getTicket(first).holder, carol);
        assertEq(relay.getTicket(first).ownershipVersion, 2);
        assertFalse(relay.getTicket(first).listed);
        assertEq(token.balanceOf(alice), 100e6 - amount);
        assertEq(token.balanceOf(carol), 100e6 - amount);
        assertEq(token.balanceOf(address(relay)), amount * 2);
        assertEq(token.allowance(carol, address(relay)), 0);

        uint64 newEntry = _join(2, carol);
        vm.startPrank(queue);
        vm.expectRevert(SeatRelist.StaleWaitlistEntry.selector);
        relay.reserveNextStandbyOffer(second, 1, 0, entry, START + 10, order, signed);
        vm.expectRevert();
        relay.reserveNextStandbyOffer(second, 1, 0, newEntry, START + 10, another, otherSigned);
        vm.stopPrank();
        assertEq(relay.getTicket(second).lastOfferId, 0);
        (uint256 active,) = relay.activeOfferFor(2, carol);
        assertEq(active, 0);
    }

    function testStandbyRevocationIsScopedAndExpiryRollsBackTheReservation() public {
        uint256 ticket = _listedGeneral();
        uint64 entry = _join(1, carol);
        bytes32 order = keccak256("revoked");
        SeatRelist.PaymentAuthorization memory signed = _standby(1, order, START + 20);
        (bytes32 nonce,,) = relay.standbyAuthorization(1, carol, order);
        vm.expectEmit(address(relay));
        emit SeatRelist.StandbyRevoked(1, carol, nonce);
        vm.prank(carol);
        assertEq(uint8(relay.revokeStandby(1, order, nonce)), uint8(SeatRelist.StandbyRevocation.Revoked));
        vm.expectEmit(address(relay));
        emit SeatRelist.StandbyRevocationSkipped(1, carol, nonce, SeatRelist.StandbyRevocation.AlreadyRevoked);
        vm.prank(carol);
        assertEq(uint8(relay.revokeStandby(1, order, nonce)), uint8(SeatRelist.StandbyRevocation.AlreadyRevoked));
        vm.prank(queue);
        vm.expectRevert(SeatRelist.StandbyRevokedByBuyer.selector);
        relay.reserveNextStandbyOffer(ticket, 1, 0, entry, START + 10, order, signed);
        bytes32 replacement = keccak256("shorter deadline");
        signed = _standby(1, replacement, START + 20);
        (,, bool revoked) = relay.standbyAuthorization(1, carol, replacement);
        assertFalse(revoked);
        vm.warp(START + 20);
        vm.prank(queue);
        vm.expectRevert();
        relay.reserveNextStandbyOffer(ticket, 1, 0, entry, START + 30, replacement, signed);
        assertEq(relay.getTicket(ticket).holder, alice);
        assertEq(relay.getTicket(ticket).lastOfferId, 0);
        assertEq(token.balanceOf(carol), 100e6);
        vm.prank(queue);
        relay.reserveNextOffer(ticket, 1, 0, entry, START + 30);
    }

    function testSponsoredStandbyRevocationIsScopedAndPreservesWaitlistEntry() public {
        uint256 ticket = _listedGeneral();
        uint64 entry = _join(1, carol);
        bytes32 orderRef = keccak256("sponsored revocation");
        (bytes32 nonce,,) = relay.standbyAuthorization(1, carol, orderRef);
        SeatRelist.PaymentAuthorization memory payment = _standby(1, orderRef, RESALE_CLOSE);
        uint64 deadline = START + 30;
        bytes memory signature = _revocation(relay, carol, orderRef, nonce, deadline, carolKey);
        SeatRelist other = _deploy();
        uint256 chainId = vm.getChainId();
        vm.chainId(chainId + 1);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, carol, orderRef, nonce, deadline, signature);
        vm.chainId(chainId);

        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        other.revokeStandbyWithAuthorization(1, carol, orderRef, nonce, deadline, signature);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, bob, orderRef, nonce, deadline, signature);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(2, carol, orderRef, nonce, deadline, signature);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, carol, bytes32(uint256(1)), nonce, deadline, signature);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, carol, orderRef, bytes32(uint256(1)), deadline, signature);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, carol, orderRef, nonce, deadline + 1, signature);

        vm.warp(deadline - 1);
        vm.deal(carol, 0);
        vm.expectEmit(address(relay));
        emit SeatRelist.StandbyRevoked(1, carol, nonce);
        vm.prank(bob);
        relay.revokeStandbyWithAuthorization(1, carol, orderRef, nonce, deadline, signature);
        assertEq(carol.balance, 0);
        (,, bool revoked) = relay.standbyAuthorization(1, carol, orderRef);
        assertTrue(revoked);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, carol, orderRef, nonce, deadline, signature);

        vm.prank(queue);
        vm.expectRevert(SeatRelist.StandbyRevokedByBuyer.selector);
        relay.reserveNextStandbyOffer(ticket, 1, 0, entry, deadline, orderRef, payment);
        (uint64 stillFirst, address nextBuyer) = relay.nextWaitlistBuyer(ticket);
        assertEq(stillFirst, entry);
        assertEq(nextBuyer, carol);
        assertEq(relay.ownerOf(ticket), alice);
    }

    function testSponsoredStandbyRevocationClosesAtDeadlineAndRejectsOldEnrollment() public {
        uint64 entry = _join(1, carol);
        bytes32 orderRef = keccak256("old enrollment");
        (bytes32 nonce,,) = relay.standbyAuthorization(1, carol, orderRef);
        uint64 deadline = START + 30;
        bytes memory signature = _revocation(relay, carol, orderRef, nonce, deadline, carolKey);
        vm.warp(deadline);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, carol, orderRef, nonce, deadline, signature);

        bytes memory longerSignature = _revocation(relay, carol, orderRef, nonce, RESALE_CLOSE + 1, carolKey);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, carol, orderRef, nonce, RESALE_CLOSE + 1, longerSignature);

        signature = _revocation(relay, carol, orderRef, nonce, RESALE_CLOSE, carolKey);
        vm.prank(carol);
        relay.updateWaitlist(1, false, entry);
        assertGt(_join(1, carol), entry);
        vm.expectRevert(SeatRelist.InvalidStandbyRevocation.selector);
        relay.revokeStandbyWithAuthorization(1, carol, orderRef, nonce, RESALE_CLOSE, signature);
        (bytes32 currentNonce,, bool revoked) = relay.standbyAuthorization(1, carol, orderRef);
        assertNotEq(currentNonce, nonce);
        assertFalse(revoked);
    }

    function testStandbyIsolatedByCategoryAndInvalidatedByPrimaryPurchase() public {
        bytes32 order = keccak256("scope");
        uint64 entry = _join(2, carol);
        SeatRelist.PaymentAuthorization memory signed = _standby(1, order, RESALE_CLOSE);
        (bytes32 original,,) = relay.standbyAuthorization(1, carol, order);
        (bytes32 otherTier,,) = relay.standbyAuthorization(2, carol, order);
        assertNotEq(original, otherTier);
        SeatRelist other = _deploy();
        (bytes32 otherEvent,,) = other.standbyAuthorization(1, carol, order);
        assertNotEq(original, otherEvent);
        uint256 first = _buy(alice, 2, keccak256("supporter1"));
        _buy(alice, 2, keccak256("supporter2"));
        vm.prank(alice);
        relay.listForResale(first);
        vm.prank(queue);
        vm.expectRevert();
        relay.reserveNextStandbyOffer(first, 1, 0, entry, START + 10, order, signed);
        _buy(carol, 1, keccak256("found a primary ticket"));
        (bytes32 updated,,) = relay.standbyAuthorization(1, carol, order);
        (bytes32 unchanged,,) = relay.standbyAuthorization(2, carol, order);
        assertNotEq(updated, original);
        assertEq(unchanged, otherTier);
        vm.expectEmit(address(relay));
        emit SeatRelist.StandbyRevocationSkipped(1, carol, original, SeatRelist.StandbyRevocation.StaleNonce);
        vm.prank(carol);
        assertEq(uint8(relay.revokeStandby(1, order, original)), uint8(SeatRelist.StandbyRevocation.StaleNonce));
        (,, bool revoked) = relay.standbyAuthorization(1, carol, order);
        assertFalse(revoked);
    }

    function _standby(uint256 tier, bytes32 order, uint64 until)
        private
        view
        returns (SeatRelist.PaymentAuthorization memory)
    {
        (bytes32 nonce, uint256 amount,) = relay.standbyAuthorization(tier, carol, order);
        return _signPayment(relay, nonce, amount, 0, until);
    }

    function _signPayment(SeatRelist eventContract, bytes32 nonce, uint256 amount, uint64 after_, uint64 before_)
        private
        view
        returns (SeatRelist.PaymentAuthorization memory)
    {
        bytes32 payload =
            keccak256(abi.encode(RECEIVE_TYPEHASH, carol, address(eventContract), amount, after_, before_, nonce));
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(carolKey, keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), payload)));
        return SeatRelist.PaymentAuthorization(after_, before_, v, r, s);
    }

    function _config() private view returns (SeatRelist.EventConfig memory) {
        return SeatRelist.EventConfig({
            paymentToken: address(token),
            organizer: organizer,
            treasury: treasury,
            queueOperator: queue,
            saleClose: SALE_CLOSE,
            resaleClose: RESALE_CLOSE,
            checkInOpen: GATE_OPEN,
            checkInClose: GATE_CLOSE,
            maxOfferDuration: OFFER_DURATION,
            name: EVENT_NAME,
            serviceFeeRecipient: feeRecipient,
            serviceFeeBps: FEE_BPS
        });
    }

    function _deploy() private returns (SeatRelist) {
        return _deploy(_config());
    }

    function _deploy(SeatRelist.EventConfig memory config) private returns (SeatRelist) {
        SeatRelist.TierConfig[] memory categories = new SeatRelist.TierConfig[](2);
        categories[0] = SeatRelist.TierConfig(PRICE, 1, GENERAL_NAME);
        categories[1] = SeatRelist.TierConfig(3_000_000, 2, "Supporter");
        address[] memory gates = new address[](2);
        gates[0] = gate;
        gates[1] = secondGate;
        return new SeatRelist(config, categories, gates);
    }

    function _fundImport(uint256 amount) private {
        token.mint(organizer, amount);
        vm.prank(organizer);
        token.approve(address(relay), amount);
    }

    function _expectedGeneralURI(string memory status) private pure returns (string memory) {
        string memory json = string.concat(
            unicode'{"name":"Harbor \\"Cup\\" \\\\ Café #1","description":"SeatRelist admission ticket","attributes":[',
            unicode'{"trait_type":"Event","value":"Harbor \\"Cup\\" \\\\ Café"},',
            '{"trait_type":"Category","value":"General \\"Floor\\""},',
            '{"trait_type":"Ticket number","value":"1"},',
            '{"trait_type":"Status","value":"',
            status,
            '"}]}'
        );
        return string.concat("data:application/json;base64,", vm.toBase64(json));
    }

    function _expectMissingToken(uint256 ticket) private {
        vm.expectRevert(SeatRelist.InvalidTicket.selector);
        relay.ownerOf(ticket);
        vm.expectRevert(SeatRelist.InvalidTicket.selector);
        relay.locked(ticket);
        vm.expectRevert(SeatRelist.InvalidTicket.selector);
        relay.tokenURI(ticket);
        vm.expectRevert(SeatRelist.InvalidTicket.selector);
        relay.getApproved(ticket);
    }

    function _buy(address buyer, uint256 tier, bytes32 id) private returns (uint256 ticket) {
        vm.startPrank(buyer);
        token.approve(address(relay), relay.getTier(tier).price);
        ticket = relay.buyPrimary(tier, id);
        vm.stopPrank();
    }

    function _revocation(SeatRelist target, address buyer, bytes32 orderRef, bytes32 nonce, uint64 deadline, uint256 key)
        private view returns (bytes memory)
    {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, target.standbyRevocationDigest(1, buyer, orderRef, nonce, deadline));
        return abi.encodePacked(r, s, v);
    }

    function _listedGeneral() private returns (uint256 ticket) {
        ticket = _buy(alice, 1, keccak256("one"));
        vm.prank(alice);
        relay.listForResale(ticket);
    }

    function _join(uint256 tierId, address buyer) private returns (uint64 id) {
        (uint64 previous,) = relay.waitlistEntries(tierId, buyer);
        vm.prank(buyer);
        relay.updateWaitlist(tierId, true, previous);
        (id,) = relay.waitlistEntries(tierId, buyer);
    }

    function _reserve(uint256 ticket, uint64 listing, uint64 lastOffer, address buyer, uint64 deadline) private {
        uint64 entry = _join(relay.getTicket(ticket).tierId, buyer);
        vm.prank(queue);
        relay.reserveNextOffer(ticket, listing, lastOffer, entry, deadline);
    }

    function _permit(
        SeatRelist eventContract,
        uint256 ticket,
        uint64 version,
        address holder,
        address gateAddress,
        uint64 epoch,
        uint64 deadline,
        uint256 key
    ) private view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(
            key, eventContract.checkInDigest(ticket, version, holder, gateAddress, epoch, deadline)
        );
        return abi.encodePacked(r, s, v);
    }
}
