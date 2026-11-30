// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {SeatRelist} from "../src/SeatRelist.sol";
import {MockUSD8} from "./MockUSD8.sol";

contract SeatRelistTest is Test {
    uint256 private constant PRICE = 2_000_000;
    uint64 private constant START = 10_000;
    uint64 private constant SALE_CLOSE = START + 100;
    uint64 private constant RESALE_CLOSE = START + 200;
    uint64 private constant GATE_OPEN = START + 220;
    uint64 private constant GATE_CLOSE = START + 500;

    MockUSD8 private token;
    SeatRelist private relay;
    address private organizer = makeAddr("organizer");
    address private treasury = makeAddr("treasury");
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
        assertEq(token.balanceOf(treasury), PRICE);
        _reserve(ticket, 1, 0, bob, START + 15);

        vm.prank(alice);
        vm.expectRevert(SeatRelist.ActiveOfferExists.selector);
        relay.withdrawListing(ticket, 1);

        vm.warp(START + 15);
        vm.prank(bob);
        vm.expectRevert(SeatRelist.OfferUnavailable.selector);
        relay.acceptOffer(ticket, 1);
        assertEq(token.balanceOf(bob), 100e6);
        _reserve(ticket, 1, 1, carol, START + 45);

        vm.prank(bob);
        vm.expectRevert(SeatRelist.Unauthorized.selector);
        relay.acceptOffer(ticket, 2);
        vm.prank(carol);
        token.approve(address(relay), PRICE);
        vm.prank(carol);
        relay.acceptOffer(ticket, 2);

        SeatRelist.Ticket memory afterSale = relay.getTicket(ticket);
        assertEq(afterSale.holder, carol);
        assertEq(afterSale.ownershipVersion, 2);
        assertFalse(afterSale.listed);
        assertEq(token.balanceOf(alice), 100e6);
        assertEq(token.balanceOf(carol), 100e6 - PRICE);
        assertEq(token.balanceOf(treasury), PRICE);
        assertEq(token.balanceOf(address(relay)), 0);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.OfferUnavailable.selector);
        relay.acceptOffer(ticket, 2);
    }

    function testImportSharesCapacityAndSupportsResaleAndCheckIn() public {
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](2);
        rows[0] = SeatRelist.ImportedTicket(alice, 1);
        rows[1] = SeatRelist.ImportedTicket(bob, 2);
        vm.prank(organizer);
        relay.importTickets(rows);
        assertEq(relay.getTier(1).sold, 1);
        assertEq(relay.getTier(2).sold, 1);
        assertEq(relay.getTicket(2).holder, bob);
        assertEq(token.balanceOf(treasury), 0);
        assertEq(relay.refundableAmount(), 5_000_000);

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
        vm.prank(organizer);
        vm.expectRevert(SeatRelist.SoldOut.selector);
        relay.importTickets(rows);
        assertEq(relay.getTier(2).sold, 0);
        assertEq(relay.refundableAmount(), PRICE);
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

    function testCancellationFundsImportedFaceValueForCurrentHolder() public {
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](1);
        rows[0] = SeatRelist.ImportedTicket(alice, 1);
        vm.prank(organizer);
        relay.importTickets(rows);
        vm.prank(organizer);
        vm.expectRevert();
        relay.cancelEvent();
        assertFalse(relay.cancelled());
        token.mint(treasury, PRICE);
        vm.prank(treasury);
        token.approve(address(relay), PRICE);
        vm.startPrank(organizer);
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

    function testCancellationRequiresFullFundingAndRefundsNewHolderOnce() public {
        uint256 ticket = _listedGeneral();
        _reserve(ticket, 1, 0, carol, START + 15);
        vm.startPrank(carol);
        token.approve(address(relay), PRICE);
        relay.acceptOffer(ticket, 1);
        vm.stopPrank();

        vm.prank(treasury);
        token.approve(address(relay), PRICE - 1);
        vm.prank(organizer);
        vm.expectRevert();
        relay.cancelEvent();
        assertFalse(relay.cancelled());

        vm.prank(treasury);
        token.approve(address(relay), PRICE);
        vm.prank(organizer);
        relay.cancelEvent();
        assertTrue(relay.cancelled());
        assertEq(token.balanceOf(address(relay)), PRICE);
        vm.prank(alice);
        vm.expectRevert(SeatRelist.Unauthorized.selector);
        relay.claimRefund(ticket);
        vm.prank(carol);
        relay.claimRefund(ticket);
        assertEq(token.balanceOf(carol), 100e6);
        assertEq(relay.refundableAmount(), 0);
        assertEq(token.balanceOf(address(relay)), 0);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.RefundUnavailable.selector);
        relay.claimRefund(ticket);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.EventIsCancelled.selector);
        relay.listForResale(ticket);
    }

    function testOrganizerCannotCancelWhenCheckInOpens() public {
        vm.warp(GATE_OPEN);
        vm.prank(organizer);
        vm.expectRevert(SeatRelist.CancellationClosed.selector);
        relay.cancelEvent();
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
        vm.prank(queue);
        vm.expectRevert(abi.encodeWithSelector(SeatRelist.BuyerHasActiveOffer.selector, first));
        relay.reserveOffer(second, 1, 0, bob, START + 15);

        // A buyer's expired reservation may be replaced on another ticket before the first listing is cleaned up.
        vm.warp(START + 10);
        _reserve(second, 1, 0, bob, START + 20);
        vm.startPrank(alice);
        relay.withdrawListing(first, 1);
        relay.listForResale(first);
        vm.stopPrank();
        (uint256 activeTicket,) = relay.activeOfferFor(2, bob);
        assertEq(activeTicket, second);

        vm.prank(queue);
        vm.expectRevert(SeatRelist.StaleListing.selector);
        relay.reserveOffer(first, 1, 1, carol, START + 20);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.StaleListing.selector);
        relay.reserveOffer(first, 2, 0, carol, START + 20);
        _reserve(first, 2, 1, carol, START + 20);
    }

    function testOfferAndGateTimeBoundaries() public {
        uint256 ticket = _listedGeneral();
        vm.warp(RESALE_CLOSE - 1);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.InvalidExpiry.selector);
        relay.reserveOffer(ticket, 1, 0, bob, RESALE_CLOSE + 1);
        _reserve(ticket, 1, 0, bob, RESALE_CLOSE);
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
        vm.prank(gate);
        relay.checkIn(ticket, 1, alice, 1, GATE_CLOSE, sig);
        assertTrue(relay.getTicket(ticket).checkedIn);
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
            assertEq(token.balanceOf(address(relay)), 0);
            assertEq(token.balanceOf(treasury), PRICE);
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
        SeatRelist.PaymentAuthorization memory signed = _standby(2, order, RESALE_CLOSE);
        SeatRelist.PaymentAuthorization memory otherSigned = _standby(2, another, RESALE_CLOSE);
        (bytes32 nonce, uint256 amount,) = relay.standbyAuthorization(2, carol, order);
        vm.prank(carol);
        vm.expectRevert(SeatRelist.Unauthorized.selector);
        relay.reserveStandbyOffer(first, 1, 0, carol, START + 10, order, signed);

        vm.prank(queue);
        relay.reserveStandbyOffer(first, 1, 0, carol, START + 10, order, signed);
        assertTrue(token.authorizationState(carol, nonce));
        assertEq(relay.getTicket(first).holder, carol);
        assertEq(relay.getTicket(first).ownershipVersion, 2);
        assertFalse(relay.getTicket(first).listed);
        assertEq(token.balanceOf(alice), 100e6 - amount);
        assertEq(token.balanceOf(carol), 100e6 - amount);
        assertEq(token.balanceOf(address(relay)), 0);
        assertEq(token.allowance(carol, address(relay)), 0);

        vm.startPrank(queue);
        vm.expectRevert();
        relay.reserveStandbyOffer(second, 1, 0, carol, START + 10, order, signed);
        vm.expectRevert();
        relay.reserveStandbyOffer(second, 1, 0, carol, START + 10, another, otherSigned);
        vm.stopPrank();
        assertEq(relay.getTicket(second).lastOfferId, 0);
        (uint256 active,) = relay.activeOfferFor(2, carol);
        assertEq(active, 0);
    }

    function testStandbyRevocationIsScopedAndExpiryRollsBackTheReservation() public {
        uint256 ticket = _listedGeneral();
        bytes32 order = keccak256("revoked");
        SeatRelist.PaymentAuthorization memory signed = _standby(1, order, START + 20);
        (bytes32 nonce,,) = relay.standbyAuthorization(1, carol, order);
        vm.prank(carol);
        relay.revokeStandby(1, order, nonce);
        vm.prank(queue);
        vm.expectRevert(SeatRelist.StandbyRevokedByBuyer.selector);
        relay.reserveStandbyOffer(ticket, 1, 0, carol, START + 10, order, signed);
        bytes32 replacement = keccak256("shorter deadline");
        signed = _standby(1, replacement, START + 20);
        (,, bool revoked) = relay.standbyAuthorization(1, carol, replacement);
        assertFalse(revoked);
        vm.warp(START + 20);
        vm.prank(queue);
        vm.expectRevert();
        relay.reserveStandbyOffer(ticket, 1, 0, carol, START + 30, replacement, signed);
        assertEq(relay.getTicket(ticket).holder, alice);
        assertEq(relay.getTicket(ticket).lastOfferId, 0);
        assertEq(token.balanceOf(carol), 100e6);
        _reserve(ticket, 1, 0, carol, START + 30);
    }

    function testStandbyIsolatedByCategoryAndInvalidatedByPrimaryPurchase() public {
        bytes32 order = keccak256("scope");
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
        relay.reserveStandbyOffer(first, 1, 0, carol, START + 10, order, signed);
        _buy(carol, 1, keccak256("found a primary ticket"));
        (bytes32 updated,,) = relay.standbyAuthorization(1, carol, order);
        (bytes32 unchanged,,) = relay.standbyAuthorization(2, carol, order);
        assertNotEq(updated, original);
        assertEq(unchanged, otherTier);
    }

    function _standby(uint256 tier, bytes32 order, uint64 until)
        private view returns (SeatRelist.PaymentAuthorization memory)
    {
        (bytes32 nonce, uint256 amount,) = relay.standbyAuthorization(tier, carol, order);
        bytes32 typeHash = keccak256(
            "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
        );
        bytes32 payload = keccak256(abi.encode(typeHash, carol, address(relay), amount, 0, until, nonce));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(carolKey, keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), payload)));
        return SeatRelist.PaymentAuthorization(0, until, v, r, s);
    }

    function _deploy() private returns (SeatRelist) {
        SeatRelist.EventConfig memory config = SeatRelist.EventConfig(
            address(token), organizer, treasury, queue, SALE_CLOSE, RESALE_CLOSE, GATE_OPEN, GATE_CLOSE, 60
        );
        SeatRelist.TierConfig[] memory categories = new SeatRelist.TierConfig[](2);
        categories[0] = SeatRelist.TierConfig(PRICE, 1);
        categories[1] = SeatRelist.TierConfig(3_000_000, 2);
        address[] memory gates = new address[](2);
        gates[0] = gate;
        gates[1] = secondGate;
        return new SeatRelist(config, categories, gates);
    }

    function _buy(address buyer, uint256 tier, bytes32 id) private returns (uint256 ticket) {
        vm.startPrank(buyer);
        token.approve(address(relay), relay.getTier(tier).price);
        ticket = relay.buyPrimary(tier, id);
        vm.stopPrank();
    }

    function _listedGeneral() private returns (uint256 ticket) {
        ticket = _buy(alice, 1, keccak256("one"));
        vm.prank(alice);
        relay.listForResale(ticket);
    }

    function _reserve(uint256 ticket, uint64 listing, uint64 lastOffer, address buyer, uint64 expiry) private {
        vm.prank(queue);
        relay.reserveOffer(ticket, listing, lastOffer, buyer, expiry);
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
