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
