// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {SeatRelist} from "../src/SeatRelist.sol";
import {MockUSD8} from "./MockUSD8.sol";

contract TicketActions is Test {
    bytes32 private constant RECEIVE_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );

    SeatRelist private immutable relay;
    MockUSD8 private immutable token;
    address[4] public attendees;
    mapping(address => uint256) private attendeeKeys;
    uint256 private purchaseSequence;
    uint256 public donations;
    bool public released;

    constructor(SeatRelist eventContract, MockUSD8 paymentToken) {
        relay = eventContract;
        token = paymentToken;
        for (uint256 i; i < attendees.length; ++i) {
            (address attendee, uint256 key) = makeAddrAndKey(string.concat("attendee", vm.toString(i)));
            attendees[i] = attendee;
            attendeeKeys[attendee] = key;
            token.mint(attendee, 25_000_000);
        }
        token.mint(relay.organizer(), 10_000_000);
    }

    function buy(uint256 seed, uint256 tierSeed, bool sponsored) external {
        if (relay.cancelled() || block.timestamp >= relay.saleClose()) return;
        uint256 tierId = 1 + tierSeed % 2;
        SeatRelist.Tier memory tier = relay.getTier(tierId);
        if (tier.sold == tier.capacity) return;
        address buyer = attendees[seed % attendees.length];
        bytes32 id = bytes32(++purchaseSequence);
        if (sponsored) {
            (bytes32 nonce, uint256 amount) = relay.primaryAuthorization(tierId, buyer, id);
            relay.buyPrimaryWithAuthorization(tierId, id, buyer, _sign(buyer, nonce, amount, relay.saleClose()));
            return;
        }
        vm.startPrank(buyer);
        token.approve(address(relay), tier.price);
        relay.buyPrimary(tierId, id);
        vm.stopPrank();
    }

    function importTicket(uint256 seed, uint256 tierSeed) external {
        if (relay.cancelled() || block.timestamp >= relay.saleClose()) return;
        uint256 tierId = 1 + tierSeed % 2;
        SeatRelist.Tier memory tier = relay.getTier(tierId);
        if (tier.sold == tier.capacity) return;
        SeatRelist.ImportedTicket[] memory rows = new SeatRelist.ImportedTicket[](1);
        rows[0] = SeatRelist.ImportedTicket(attendees[seed % attendees.length], tierId);
        if (relay.importIssued(keccak256(abi.encode(rows)))) return;
        vm.startPrank(relay.organizer());
        token.approve(address(relay), tier.price);
        relay.importTickets(rows);
        vm.stopPrank();
    }

    function list(uint256 seed) external {
        if (_resaleClosed()) return;
        uint256 ticketId = _ticketId(seed);
        if (ticketId == 0) return;
        SeatRelist.Ticket memory ticket = relay.getTicket(ticketId);
        SeatRelist.Tier memory tier = relay.getTier(ticket.tierId);
        if (ticket.listed || tier.sold != tier.capacity) return;
        vm.prank(ticket.holder);
        relay.listForResale(ticketId);
    }

    function changeWaitlist(uint256 seed, uint256 tierSeed) external {
        uint256 tierId = 1 + tierSeed % 2;
        address buyer = attendees[seed % attendees.length];
        (uint64 entryId, bool waiting) = relay.waitlistEntries(tierId, buyer);
        if (!waiting) {
            if (_resaleClosed()) return;
            (uint256 activeTicket,) = relay.activeOfferFor(tierId, buyer);
            if (activeTicket != 0) return;
        }
        vm.prank(buyer);
        relay.updateWaitlist(tierId, !waiting, entryId);
    }

    function offer(uint256 seed, bool standby) external {
        uint256 ticketId = _ticketId(seed);
        if (ticketId == 0) return;
        SeatRelist.Ticket memory ticket = relay.getTicket(ticketId);
        (uint64 entryId, address buyer) = relay.nextWaitlistBuyer(ticketId);
        if (entryId == 0) return;
        uint64 deadline = uint64(block.timestamp + 20);
        address queueOperator = relay.queueOperator();
        if (standby) {
            bytes32 order = bytes32(++purchaseSequence);
            (bytes32 nonce, uint256 amount,) = relay.standbyAuthorization(ticket.tierId, buyer, order);
            SeatRelist.PaymentAuthorization memory authorization = _sign(buyer, nonce, amount, relay.resaleClose());
            vm.prank(queueOperator);
            relay.reserveNextStandbyOffer(ticketId, ticket.listingId, ticket.lastOfferId, entryId, deadline, order, authorization);
        } else {
            vm.prank(queueOperator);
            relay.reserveNextOffer(ticketId, ticket.listingId, ticket.lastOfferId, entryId, deadline);
        }
    }

    function settle(uint256 seed, bool sponsored) external {
        if (_resaleClosed()) return;
        uint256 ticketId = _ticketId(seed);
        if (ticketId == 0) return;
        (SeatRelist.Offer memory reservation, bool active) = relay.getOffer(ticketId);
        if (!active) return;
        if (sponsored) {
            (bytes32 nonce, uint256 amount,, uint64 expiresAt) =
                relay.resaleAuthorization(ticketId, reservation.id, reservation.buyer);
            relay.acceptOfferWithAuthorization(
                ticketId, reservation.id, reservation.buyer, _sign(reservation.buyer, nonce, amount, expiresAt)
            );
            return;
        }
        uint256 tierId = relay.getTicket(ticketId).tierId;
        uint256 price = relay.getTier(tierId).price;
        vm.startPrank(reservation.buyer);
        token.approve(address(relay), price);
        relay.acceptOffer(ticketId, reservation.id);
        vm.stopPrank();
    }

    function cancel() external {
        if (relay.cancelled() || block.timestamp >= relay.checkInOpen() || relay.refundableAmount() == 0) return;
        vm.prank(relay.organizer());
        relay.cancelEvent();
    }

    function refund(uint256 seed) external {
        if (!relay.cancelled()) return;
        uint256 ticketId = _ticketId(seed);
        if (ticketId == 0 || relay.refundClaimed(ticketId)) return;
        vm.prank(relay.getTicket(ticketId).holder);
        relay.claimRefund(ticketId);
    }

    function release() external {
        if (relay.cancelled() || block.timestamp < relay.checkInOpen() || relay.refundableAmount() == 0) return;
        relay.releaseProceeds();
        released = true;
    }

    function donate(uint256 seed) external {
        uint256 amount = seed % 10_000;
        token.mint(address(relay), amount);
        donations += amount;
    }

    function advance(uint256 seed) external {
        vm.warp(block.timestamp + seed % 100);
    }

    function _sign(address buyer, bytes32 nonce, uint256 amount, uint64 expiresAt)
        private view returns (SeatRelist.PaymentAuthorization memory)
    {
        bytes32 payload = keccak256(abi.encode(RECEIVE_TYPEHASH, buyer, address(relay), amount, 0, expiresAt, nonce));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), payload));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(attendeeKeys[buyer], digest);
        return SeatRelist.PaymentAuthorization(0, expiresAt, v, r, s);
    }

    function _resaleClosed() private view returns (bool) {
        return relay.cancelled() || block.timestamp >= relay.resaleClose();
    }

    function _ticketId(uint256 seed) private view returns (uint256) {
        uint256 count = relay.nextTicketId() - 1;
        return count == 0 ? 0 : seed % count + 1;
    }
}

/// forge-config: default.invariant.fail-on-revert = true
contract SeatRelistInvariantTest is Test {
    MockUSD8 private token;
    SeatRelist private relay;
    TicketActions private actions;
    address private treasury = makeAddr("invariantTreasury");

    function setUp() public {
        vm.warp(10_000);
        token = new MockUSD8();
        address operator = makeAddr("invariantQueue");
        uint64 now_ = uint64(block.timestamp);
        SeatRelist.EventConfig memory config = SeatRelist.EventConfig({
            paymentToken: address(token),
            organizer: address(this),
            treasury: treasury,
            queueOperator: operator,
            saleClose: now_ + 120,
            resaleClose: now_ + 180,
            checkInOpen: now_ + 200,
            checkInClose: now_ + 300,
            maxOfferDuration: 60,
            name: "Invariant event",
            serviceFeeRecipient: address(this),
            serviceFeeBps: 100
        });
        SeatRelist.TierConfig[] memory categories = new SeatRelist.TierConfig[](2);
        categories[0] = SeatRelist.TierConfig(2_000_000, 2, "General");
        categories[1] = SeatRelist.TierConfig(3_000_000, 2, "Supporter");
        relay = new SeatRelist(config, categories, new address[](0));
        actions = new TicketActions(relay, token);
        bytes4[] memory selectors = new bytes4[](11);
        selectors[0] = TicketActions.buy.selector;
        selectors[1] = TicketActions.list.selector;
        selectors[2] = TicketActions.offer.selector;
        selectors[3] = TicketActions.settle.selector;
        selectors[4] = TicketActions.advance.selector;
        selectors[5] = TicketActions.importTicket.selector;
        selectors[6] = TicketActions.cancel.selector;
        selectors[7] = TicketActions.refund.selector;
        selectors[8] = TicketActions.release.selector;
        selectors[9] = TicketActions.donate.selector;
        selectors[10] = TicketActions.changeWaitlist.selector;
        targetSelector(FuzzSelector(address(actions), selectors));
        targetContract(address(actions));
    }

    function invariant_escrowCoversOutstandingRefundLiability() public view {
        uint256 liability = 0;
        for (uint256 id = 1; id < relay.nextTicketId(); ++id) {
            if (!relay.refundClaimed(id)) liability += relay.getTier(relay.getTicket(id).tierId).price;
        }
        uint256 balance = token.balanceOf(address(relay));
        if (actions.released()) {
            assertFalse(relay.cancelled());
            assertGe(block.timestamp, relay.checkInOpen());
            assertEq(relay.refundableAmount(), 0);
        } else {
            assertEq(relay.refundableAmount(), liability);
            assertGe(balance, liability);
            assertEq(token.balanceOf(treasury), 0);
        }
        assertEq(balance, relay.refundableAmount() + actions.donations());
        assertLe(relay.primaryProceeds(), relay.refundableAmount());
    }

    function invariant_capacityOwnershipAndOffersStayConsistent() public view {
        SeatRelist.Tier memory general = relay.getTier(1);
        SeatRelist.Tier memory supporter = relay.getTier(2);
        assertLe(general.sold, general.capacity);
        assertLe(supporter.sold, supporter.capacity);
        assertEq(relay.nextTicketId() - 1, uint256(general.sold) + uint256(supporter.sold));

        for (uint256 id = 1; id < relay.nextTicketId(); ++id) {
            SeatRelist.Ticket memory ticket = relay.getTicket(id);
            assertNotEq(ticket.holder, address(0));
            assertGe(ticket.ownershipVersion, 1);
            assertLe(ticket.ownershipVersion - 1, ticket.lastOfferId);
            if (!relay.refundClaimed(id)) assertEq(relay.ownerOf(id), ticket.holder);
            (SeatRelist.Offer memory offer, bool active) = relay.getOffer(id);
            if (!active) continue;
            assertTrue(ticket.listed);
            assertNotEq(offer.buyer, ticket.holder);
            (uint256 activeTicket, uint64 activeOffer) = relay.activeOfferFor(ticket.tierId, offer.buyer);
            assertEq(activeTicket, id);
            assertEq(activeOffer, offer.id);
            (, bool waiting) = relay.waitlistEntries(ticket.tierId, offer.buyer);
            assertFalse(waiting);
        }

        for (uint256 i; i < 4; ++i) {
            address attendee = actions.attendees(i);
            uint256 count = 0;
            for (uint256 id = 1; id < relay.nextTicketId(); ++id) {
                if (!relay.refundClaimed(id) && relay.getTicket(id).holder == attendee) ++count;
            }
            assertEq(relay.balanceOf(attendee), count);
        }
    }

    function invariant_oldestEligibleEntryIsNext() public view {
        if (relay.cancelled() || block.timestamp >= relay.resaleClose()) return;
        for (uint256 id = 1; id < relay.nextTicketId(); ++id) {
            SeatRelist.Ticket memory ticket = relay.getTicket(id);
            (, bool active) = relay.getOffer(id);
            if (!ticket.listed || active) continue;
            uint64 expectedId;
            address expectedBuyer;
            uint64 oldestId;
            address oldestBuyer;
            for (uint256 index; index < 4; ++index) {
                address buyer = actions.attendees(index);
                (uint64 entryId, bool waiting) = relay.waitlistEntries(ticket.tierId, buyer);
                if (!waiting) continue;
                if (oldestId == 0 || entryId < oldestId) {
                    oldestId = entryId;
                    oldestBuyer = buyer;
                }
                if (buyer != ticket.holder && (expectedId == 0 || entryId < expectedId)) {
                    expectedId = entryId;
                    expectedBuyer = buyer;
                }
            }
            if (oldestBuyer == ticket.holder && _availableTo(ticket.tierId, oldestBuyer)) {
                expectedId = 0;
                expectedBuyer = address(0);
            }
            (uint64 nextId, address nextBuyer) = relay.nextWaitlistBuyer(id);
            assertEq(nextId, expectedId);
            assertEq(nextBuyer, expectedBuyer);
        }
    }

    function _availableTo(uint256 tierId, address buyer) private view returns (bool) {
        for (uint256 id = 1; id < relay.nextTicketId(); ++id) {
            SeatRelist.Ticket memory ticket = relay.getTicket(id);
            (, bool active) = relay.getOffer(id);
            if (ticket.tierId == tierId && ticket.listed && !active && ticket.holder != buyer) return true;
        }
        return false;
    }
}
