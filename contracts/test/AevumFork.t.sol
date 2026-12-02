// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SeatRelist} from "../src/SeatRelist.sol";

interface IOfficialUSD8 {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function authorizationState(address authorizer, bytes32 nonce) external view returns (bool);
}

contract AevumForkTest is Test {
    IERC20Metadata private constant TOKEN = IERC20Metadata(0x456569838f1d43009A91ebA4263147Afd7233483);
    uint256 private constant PRICE = 2_000_000;
    address private feeRecipient = makeAddr("fork-fee-recipient");
    bytes32 private constant RECEIVE_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );

    function testOfficialTokenPrimaryAndResale() public {
        vm.skip(block.chainid != 44005);
        assertEq(TOKEN.decimals(), 6);
        address seller = makeAddr("seller");
        address buyer = makeAddr("buyer");
        uint64 t = uint64(block.timestamp);
        SeatRelist relay = _event(t);

        deal(address(TOKEN), seller, PRICE);
        deal(address(TOKEN), buyer, PRICE);
        uint256 treasuryBefore = TOKEN.balanceOf(address(this));
        vm.startPrank(seller);
        TOKEN.approve(address(relay), PRICE);
        uint256 ticket = relay.buyPrimary(1, keccak256("fork-primary"));
        relay.listForResale(ticket);
        vm.stopPrank();

        relay.reserveNextOffer(ticket, 1, 0, _join(relay, buyer), t + 60);
        vm.startPrank(buyer);
        TOKEN.approve(address(relay), PRICE);
        relay.acceptOffer(ticket, 1);
        vm.stopPrank();
        assertEq(relay.ownerOf(ticket), buyer);
        assertEq(TOKEN.balanceOf(seller), PRICE);
        assertEq(TOKEN.balanceOf(buyer), 0);
        assertEq(TOKEN.balanceOf(address(this)), treasuryBefore);
        assertEq(TOKEN.balanceOf(address(relay)), PRICE);

        uint256 feesBefore = TOKEN.balanceOf(feeRecipient);
        vm.warp(relay.checkInClose());
        relay.releaseProceeds();
        assertEq(TOKEN.balanceOf(address(this)) - treasuryBefore, PRICE - PRICE / 100);
        assertEq(TOKEN.balanceOf(feeRecipient) - feesBefore, PRICE / 100);
        assertEq(TOKEN.balanceOf(address(relay)), 0);
    }

    function testOfficialTokenSponsoredPrimaryWithoutAllowance() public {
        vm.skip(block.chainid != 44005);
        (address buyer, uint256 buyerKey) = makeAddrAndKey("primary-buyer");
        address relayer = makeAddr("primary-relayer");
        uint64 t = uint64(block.timestamp);
        SeatRelist relay = _event(t);
        bytes32 purchaseId = keccak256("sponsored primary");
        (bytes32 nonce, uint256 amount) = relay.primaryAuthorization(1, buyer, purchaseId);
        SeatRelist.PaymentAuthorization memory authorization = _sign(relay, buyer, buyerKey, nonce, t - 1, t + 100);
        deal(address(TOKEN), buyer, PRICE);
        vm.deal(buyer, 0);

        vm.prank(relayer);
        uint256 ticket = relay.buyPrimaryWithAuthorization(1, purchaseId, buyer, authorization);
        assertEq(amount, PRICE);
        assertEq(relay.ownerOf(ticket), buyer);
        assertTrue(relay.locked(ticket));
        assertEq(relay.primaryPurchaseTicket(buyer, purchaseId), ticket);
        assertTrue(IOfficialUSD8(address(TOKEN)).authorizationState(buyer, nonce));
        assertEq(TOKEN.allowance(buyer, address(relay)), 0);
        assertEq(TOKEN.balanceOf(buyer), 0);
        assertEq(TOKEN.balanceOf(address(relay)), PRICE);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(SeatRelist.PurchaseAlreadySettled.selector, ticket));
        relay.buyPrimaryWithAuthorization(1, purchaseId, buyer, authorization);

        vm.warp(relay.checkInOpen());
        relay.cancelEvent();
        vm.prank(relayer);
        relay.claimRefund(ticket);
        assertEq(buyer.balance, 0);
        assertEq(TOKEN.balanceOf(buyer), PRICE);
        assertEq(TOKEN.balanceOf(address(relay)), 0);
        assertEq(relay.balanceOf(buyer), 0);
    }

    function testOfficialTokenSponsoredResaleAndRefund() public {
        vm.skip(block.chainid != 44005);
        address seller = makeAddr("relay-seller");
        (address buyer, uint256 buyerKey) = makeAddrAndKey("relay-buyer");
        address relayer = makeAddr("relayer");
        uint64 t = uint64(block.timestamp);
        SeatRelist relay = _event(t);
        deal(address(TOKEN), seller, PRICE);
        deal(address(TOKEN), buyer, PRICE);
        vm.startPrank(seller);
        TOKEN.approve(address(relay), PRICE);
        uint256 ticketId = relay.buyPrimary(1, keccak256("fork-relay-primary"));
        relay.listForResale(ticketId);
        vm.stopPrank();
        relay.reserveNextOffer(ticketId, 1, 0, _join(relay, buyer), t + 60);
        (bytes32 nonce,,, uint64 expiresAt) = relay.resaleAuthorization(ticketId, 1, buyer);
        SeatRelist.PaymentAuthorization memory authorization = _sign(relay, buyer, buyerKey, nonce, t - 1, expiresAt);

        vm.prank(relayer);
        relay.acceptOfferWithAuthorization(ticketId, 1, buyer, authorization);
        assertTrue(IOfficialUSD8(address(TOKEN)).authorizationState(buyer, nonce));
        assertEq(relay.ownerOf(ticketId), buyer);
        assertEq(TOKEN.balanceOf(seller), PRICE);
        assertEq(TOKEN.balanceOf(buyer), 0);
        assertEq(TOKEN.balanceOf(address(relay)), PRICE);
        vm.prank(relayer);
        vm.expectRevert(SeatRelist.OfferUnavailable.selector);
        relay.acceptOfferWithAuthorization(ticketId, 1, buyer, authorization);

        relay.cancelEvent();
        vm.prank(buyer);
        relay.claimRefund(ticketId);
        assertEq(TOKEN.balanceOf(buyer), PRICE);
        assertEq(TOKEN.balanceOf(address(relay)), 0);
    }

    function testOfficialTokenStandbyWithoutAllowance() public {
        vm.skip(block.chainid != 44005);
        (address buyer, uint256 key) = makeAddrAndKey("standby-wallet");
        address seller = makeAddr("standby-seller");
        uint64 t = uint64(block.timestamp);
        SeatRelist relay = _event(t);
        uint64 entry = _join(relay, buyer);
        bytes32 order = keccak256("waiting before listing");
        (bytes32 nonce,,) = relay.standbyAuthorization(1, buyer, order);
        SeatRelist.PaymentAuthorization memory authorization = _sign(relay, buyer, key, nonce, 0, t + 180);
        deal(address(TOKEN), seller, PRICE);
        deal(address(TOKEN), buyer, PRICE);
        vm.startPrank(seller);
        TOKEN.approve(address(relay), PRICE);
        uint256 ticket = relay.buyPrimary(1, keccak256("standby-primary"));
        relay.listForResale(ticket);
        vm.stopPrank();
        relay.reserveNextStandbyOffer(ticket, 1, 0, entry, t + 20, order, authorization);
        assertTrue(IOfficialUSD8(address(TOKEN)).authorizationState(buyer, nonce));
        assertEq(TOKEN.allowance(buyer, address(relay)), 0);
        assertEq(TOKEN.balanceOf(seller), PRICE);
        assertEq(TOKEN.balanceOf(buyer), 0);
        assertEq(TOKEN.balanceOf(address(relay)), PRICE);
        assertEq(relay.ownerOf(ticket), buyer);
    }

    function _event(uint64 t) private returns (SeatRelist) {
        SeatRelist.EventConfig memory config = SeatRelist.EventConfig({
            paymentToken: address(TOKEN),
            organizer: address(this),
            treasury: address(this),
            queueOperator: address(this),
            saleClose: t + 100,
            resaleClose: t + 200,
            checkInOpen: t + 200,
            checkInClose: t + 300,
            maxOfferDuration: 60,
            name: "Aevum fork",
            serviceFeeRecipient: feeRecipient,
            serviceFeeBps: 100
        });
        SeatRelist.TierConfig[] memory categories = new SeatRelist.TierConfig[](1);
        categories[0] = SeatRelist.TierConfig(PRICE, 1, "General");
        return new SeatRelist(config, categories, new address[](0));
    }

    function _join(SeatRelist relay, address buyer) private returns (uint64 id) {
        vm.prank(buyer);
        relay.updateWaitlist(1, true, 0);
        (id,) = relay.waitlistEntries(1, buyer);
    }

    function _sign(SeatRelist relay, address buyer, uint256 buyerKey, bytes32 nonce, uint64 validAfter, uint64 validBefore)
        private view returns (SeatRelist.PaymentAuthorization memory)
    {
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", IOfficialUSD8(address(TOKEN)).DOMAIN_SEPARATOR(),
            keccak256(abi.encode(RECEIVE_TYPEHASH, buyer, address(relay), PRICE, validAfter, validBefore, nonce))));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(buyerKey, digest);
        return SeatRelist.PaymentAuthorization(validAfter, validBefore, v, r, s);
    }
}
