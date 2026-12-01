// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @notice Permissionless ERC-721 identities for agents. Each holder controls its signing wallet.
contract AgentRegistry is ERC721 {
    error InvalidAgentMetadata();
    error InvalidOperator();
    error NotAgentOwner();

    event AgentRegistered(uint256 indexed agentId, address indexed owner, string name, string endpoint);
    event AgentOperatorUpdated(uint256 indexed agentId, address indexed operator);

    struct Agent {
        string name;
        string endpoint;
        address operator;
    }

    uint256 private nextAgentId;
    mapping(uint256 agentId => Agent) private agents;

    constructor() ERC721("SeatRelist Agent Registry", "SEATAGENT") {}

    function register(string calldata name_, string calldata endpoint, address operator)
        external
        returns (uint256 agentId)
    {
        if (bytes(name_).length == 0 || bytes(name_).length > 80 || bytes(endpoint).length == 0 || bytes(endpoint).length > 256) {
            revert InvalidAgentMetadata();
        }
        if (operator == address(0)) revert InvalidOperator();
        agentId = ++nextAgentId;
        agents[agentId] = Agent(name_, endpoint, operator);
        emit AgentRegistered(agentId, msg.sender, name_, endpoint);
        emit AgentOperatorUpdated(agentId, operator);
        _safeMint(msg.sender, agentId);
    }

    function getAgent(uint256 agentId) external view returns (Agent memory) {
        _requireOwned(agentId);
        return agents[agentId];
    }

    /// @notice An owner can set the operator to zero to disable new requests.
    function setOperator(uint256 agentId, address operator) external {
        if (ownerOf(agentId) != msg.sender) revert NotAgentOwner();
        agents[agentId].operator = operator;
        emit AgentOperatorUpdated(agentId, operator);
    }

    function tokenURI(uint256 agentId) public view override returns (string memory) {
        _requireOwned(agentId);
        Agent storage agent = agents[agentId];
        bytes memory metadata = abi.encodePacked(
            '{"name":"', Strings.escapeJSON(agent.name),
            '","external_url":"', Strings.escapeJSON(agent.endpoint), '"}'
        );
        return string.concat("data:application/json;base64,", Base64.encode(metadata));
    }

    function _update(address to, uint256 agentId, address auth) internal override returns (address from) {
        from = super._update(to, agentId, auth);
        if (from != address(0) && from != to) {
            delete agents[agentId].operator;
            emit AgentOperatorUpdated(agentId, address(0));
        }
    }
}
