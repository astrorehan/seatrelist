// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {SeatRelist} from "../src/SeatRelist.sol";
import {MockUSD8} from "./MockUSD8.sol";

contract TicketActions is Test {
    SeatRelist private immutable relay;
    MockUSD8 private immutable token;
    address private immutable queueOperator;
    address[4] public attendees;
    uint256 private purchaseSequence;

    constructor(SeatRelist eventContract, MockUSD8 paymentToken, address queue) {
        relay = eventContract;
        token = paymentToken;
        queueOperator = queue;
        for (uint256 i; i < attendees.length; ++i) {
            attendees[i] = makeAddr(string.concat("attendee", vm.toString(i)));
            token.mint(attendees[i], 25_000_000);
        }
    }

    function buy(uint256 seed, uint256 tierSeed) external {
        uint256 tierId = 1 + tierSeed % 2;
        SeatRelist.Tier memory tier = relay.getTier(tierId);
        if (tier.sold == tier.capacity) return;
        address buyer = attendees[seed % attendees.length];
        bytes32 id = bytes32(++purchaseSequence);
        vm.startPrank(buyer);
        token.approve(address(relay), tier.price);
        relay.buyPrimary(tierId, id);
        vm.stopPrank();
    }

    function list(uint256 seed) external {
        uint256 ticketId = _ticketId(seed);
        if (ticketId == 0) return;
        SeatRelist.Ticket memory ticket = relay.getTicket(ticketId);
        SeatRelist.Tier memory tier = relay.getTier(ticket.tierId);
        if (ticket.listed || tier.sold != tier.capacity) return;
        vm.prank(ticket.holder);
        relay.listForResale(ticketId);
    }

    function offer(uint256 seed, uint256 buyerSeed) external {
        uint256 ticketId = _ticketId(seed);
        if (ticketId == 0) return;
        SeatRelist.Ticket memory ticket = relay.getTicket(ticketId);
        (, bool active) = relay.getOffer(ticketId);
        address buyer = attendees[buyerSeed % attendees.length];
        (uint256 otherTicket,) = relay.activeOfferFor(ticket.tierId, buyer);
        if (!ticket.listed || active || buyer == ticket.holder || otherTicket != 0) return;
        vm.prank(queueOperator);
        relay.reserveOffer(ticketId, ticket.listingId, ticket.lastOfferId, buyer, uint64(block.timestamp + 20));
    }

    function settle(uint256 seed) external {
        uint256 ticketId = _ticketId(seed);
        if (ticketId == 0) return;
        SeatRelist.Ticket memory ticket = relay.getTicket(ticketId);
        (SeatRelist.Offer memory reservation, bool active) = relay.getOffer(ticketId);
        if (!active) return;
        uint256 price = relay.getTier(ticket.tierId).price;
        vm.startPrank(reservation.buyer);
        token.approve(address(relay), price);
        relay.acceptOffer(ticketId, reservation.id);
        vm.stopPrank();
    }

    function advance(uint256 seed) external {
        vm.warp(block.timestamp + seed % 30);
    }

    function _ticketId(uint256 seed) private view returns (uint256) {
        uint256 count = relay.nextTicketId() - 1;
        return count == 0 ? 0 : seed % count + 1;
    }
}

contract SeatRelistInvariantTest is Test {
    MockUSD8 private token;
    SeatRelist private relay;
    TicketActions private actions;
    address private treasury = makeAddr("invariantTreasury");

    function setUp() public {
        token = new MockUSD8();
        address operator = makeAddr("invariantQueue");
        uint64 now_ = uint64(block.timestamp);
        SeatRelist.EventConfig memory config = SeatRelist.EventConfig(
            address(token),
            address(this),
            treasury,
            operator,
            now_ + 1 days,
            now_ + 2 days,
            now_ + 2 days,
            now_ + 3 days,
            60
        );
        SeatRelist.TierConfig[] memory categories = new SeatRelist.TierConfig[](2);
        categories[0] = SeatRelist.TierConfig(2_000_000, 2);
        categories[1] = SeatRelist.TierConfig(3_000_000, 2);
        relay = new SeatRelist(config, categories, new address[](0));
        actions = new TicketActions(relay, token, operator);
        bytes4[] memory selectors = new bytes4[](5);
        selectors[0] = TicketActions.buy.selector;
        selectors[1] = TicketActions.list.selector;
        selectors[2] = TicketActions.offer.selector;
        selectors[3] = TicketActions.settle.selector;
        selectors[4] = TicketActions.advance.selector;
        targetSelector(FuzzSelector(address(actions), selectors));
        targetContract(address(actions));
    }

    function invariant_capacityAndFundsStayConsistent() public view {
        SeatRelist.Tier memory general = relay.getTier(1);
        SeatRelist.Tier memory supporter = relay.getTier(2);
        assertLe(general.sold, general.capacity);
        assertLe(supporter.sold, supporter.capacity);
        assertEq(relay.nextTicketId() - 1, uint256(general.sold) + uint256(supporter.sold));
        assertEq(token.balanceOf(treasury), general.sold * general.price + supporter.sold * supporter.price);
        assertEq(token.balanceOf(address(relay)), 0);

        for (uint256 id = 1; id < relay.nextTicketId(); ++id) {
            SeatRelist.Ticket memory ticket = relay.getTicket(id);
            assertNotEq(ticket.holder, address(0));
            assertGe(ticket.ownershipVersion, 1);
            assertLe(ticket.ownershipVersion - 1, ticket.lastOfferId);
            (SeatRelist.Offer memory offer, bool active) = relay.getOffer(id);
            if (!active) continue;
            assertTrue(ticket.listed);
            assertNotEq(offer.buyer, ticket.holder);
            (uint256 activeTicket, uint64 activeOffer) = relay.activeOfferFor(ticket.tierId, offer.buyer);
            assertEq(activeTicket, id);
            assertEq(activeOffer, offer.id);
        }
    }
}
