// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {AgentRegistry} from "../src/AgentRegistry.sol";

contract AgentRegistryTest is Test {
    AgentRegistry private registry;
    address private owner = makeAddr("owner");
    address private nextOwner = makeAddr("nextOwner");
    address private operator = makeAddr("operator");

    function setUp() public {
        registry = new AgentRegistry();
    }

    function testRegistersDistinctERC721Identities() public {
        uint256 id = register();
        vm.prank(nextOwner);
        uint256 nextId = registry.register("Example Agent", "https://example.org/mcp", nextOwner);
        assertEq(id, 1);
        assertEq(nextId, 2);
        assertEq(registry.ownerOf(id), owner);
        assertEq(registry.balanceOf(owner), 1);
        assertTrue(registry.supportsInterface(type(IERC721).interfaceId));
        AgentRegistry.Agent memory agent = registry.getAgent(id);
        assertEq(agent.name, "SeatRelist Concierge");
        assertEq(agent.endpoint, "https://www.seatrelist.xyz/mcp");
        assertEq(agent.operator, operator);
        assertTrue(bytes(registry.tokenURI(id)).length > 0);
        assertEq(address(registry).balance, 0);
    }

    function testOnlyOwnerCanChangeOperator() public {
        uint256 id = register();
        vm.prank(owner);
        registry.approve(nextOwner, id);
        vm.prank(nextOwner);
        vm.expectRevert(AgentRegistry.NotAgentOwner.selector);
        registry.setOperator(id, nextOwner);
        vm.prank(owner);
        registry.setOperator(id, address(0));
        assertEq(registry.getAgent(id).operator, address(0));
        vm.prank(owner);
        registry.setOperator(id, nextOwner);
        assertEq(registry.getAgent(id).operator, nextOwner);
    }

    function testTransferClearsOperator() public {
        uint256 id = register();
        vm.prank(owner);
        registry.transferFrom(owner, nextOwner, id);
        assertEq(registry.ownerOf(id), nextOwner);
        assertEq(registry.getAgent(id).operator, address(0));
        vm.prank(nextOwner);
        registry.setOperator(id, nextOwner);
        assertEq(registry.getAgent(id).operator, nextOwner);
    }

    function testInvalidRegistrationAndUnknownID() public {
        vm.expectRevert(AgentRegistry.InvalidAgentMetadata.selector);
        registry.register("", "https://example.org/mcp", operator);
        vm.expectRevert(AgentRegistry.InvalidAgentMetadata.selector);
        registry.register("Example Agent", "", operator);
        vm.expectRevert(AgentRegistry.InvalidOperator.selector);
        registry.register("Example Agent", "https://example.org/mcp", address(0));
        vm.expectRevert(abi.encodeWithSignature("ERC721NonexistentToken(uint256)", 1));
        registry.getAgent(1);
        assertEq(register(), 1);
    }

    function register() private returns (uint256) {
        vm.prank(owner);
        return registry.register("SeatRelist Concierge", "https://www.seatrelist.xyz/mcp", operator);
    }
}
