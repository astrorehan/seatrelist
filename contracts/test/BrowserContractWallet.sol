// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

contract BrowserContractWallet is IERC1271 {
    address private immutable firstOwner;
    address private immutable secondOwner;

    constructor(address first, address second) {
        firstOwner = first;
        secondOwner = second;
    }

    function isValidSignature(bytes32 digest, bytes calldata signature) external view returns (bytes4) {
        if (signature.length < 130) return 0xffffffff;
        // Both owners sign the requested digest and any trailing authorization context.
        bytes32 scoped = keccak256(abi.encode(digest, keccak256(signature[130:])));
        if (
            ECDSA.recover(scoped, signature[:65]) == firstOwner
                && ECDSA.recover(scoped, signature[65:130]) == secondOwner
        ) {
            return IERC1271.isValidSignature.selector;
        }
        return 0xffffffff;
    }
}
