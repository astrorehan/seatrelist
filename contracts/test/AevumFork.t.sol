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

        relay.reserveOffer(ticket, 1, 0, buyer, t + 60);
        vm.startPrank(buyer);
        TOKEN.approve(address(relay), PRICE);
        relay.acceptOffer(ticket, 1);
        vm.stopPrank();
        assertEq(relay.getTicket(ticket).holder, buyer);
        assertEq(TOKEN.balanceOf(seller), PRICE);
        assertEq(TOKEN.balanceOf(buyer), 0);
        assertEq(TOKEN.balanceOf(address(this)) - treasuryBefore, PRICE);
        assertEq(TOKEN.balanceOf(address(relay)), 0);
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
        relay.reserveOffer(ticketId, 1, 0, buyer, t + 60);
        (bytes32 nonce,,, uint64 expiresAt) = relay.resaleAuthorization(ticketId, 1, buyer);
        SeatRelist.PaymentAuthorization memory authorization = _sign(relay, buyer, buyerKey, nonce, t - 1, expiresAt);

        vm.prank(relayer);
        relay.acceptOfferWithAuthorization(ticketId, 1, buyer, authorization);
        assertTrue(IOfficialUSD8(address(TOKEN)).authorizationState(buyer, nonce));
        assertEq(relay.getTicket(ticketId).holder, buyer);
        assertEq(TOKEN.balanceOf(seller), PRICE);
        assertEq(TOKEN.balanceOf(buyer), 0);
        assertEq(TOKEN.balanceOf(address(relay)), 0);
        vm.prank(relayer);
        vm.expectRevert(SeatRelist.OfferUnavailable.selector);
        relay.acceptOfferWithAuthorization(ticketId, 1, buyer, authorization);

        TOKEN.approve(address(relay), PRICE);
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
        relay.reserveStandbyOffer(ticket, 1, 0, buyer, t + 20, order, authorization);
        assertTrue(IOfficialUSD8(address(TOKEN)).authorizationState(buyer, nonce));
        assertEq(TOKEN.allowance(buyer, address(relay)), 0);
        assertEq(TOKEN.balanceOf(seller), PRICE);
        assertEq(TOKEN.balanceOf(buyer), 0);
        assertEq(TOKEN.balanceOf(address(relay)), 0);
        assertEq(relay.getTicket(ticket).holder, buyer);
    }

    function _event(uint64 t) private returns (SeatRelist) {
        SeatRelist.EventConfig memory config = SeatRelist.EventConfig(
            address(TOKEN), address(this), address(this), address(this), t + 100, t + 200, t + 200, t + 300, 60
        );
        SeatRelist.TierConfig[] memory categories = new SeatRelist.TierConfig[](1);
        categories[0] = SeatRelist.TierConfig(PRICE, 1);
        return new SeatRelist(config, categories, new address[](0));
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
