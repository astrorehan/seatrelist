// Generated from forge build by scripts/export-contract.mjs.
export const seatRelistAbi = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "config",
        "type": "tuple",
        "internalType": "struct SeatRelist.EventConfig",
        "components": [
          {
            "name": "paymentToken",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "organizer",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "treasury",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "queueOperator",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "saleClose",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "resaleClose",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "checkInOpen",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "checkInClose",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "maxOfferDuration",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "name",
            "type": "string",
            "internalType": "string"
          },
          {
            "name": "serviceFeeRecipient",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "serviceFeeBps",
            "type": "uint16",
            "internalType": "uint16"
          }
        ]
      },
      {
        "name": "categories",
        "type": "tuple[]",
        "internalType": "struct SeatRelist.TierConfig[]",
        "components": [
          {
            "name": "price",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "capacity",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "name",
            "type": "string",
            "internalType": "string"
          }
        ]
      },
      {
        "name": "initialGates",
        "type": "address[]",
        "internalType": "address[]"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "CHECK_IN_TYPEHASH",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "MAX_IMPORT_SIZE",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "MAX_SERVICE_FEE_BPS",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint16",
        "internalType": "uint16"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "acceptOffer",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "offerId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "acceptOfferWithAuthorization",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "offerId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "authorization",
        "type": "tuple",
        "internalType": "struct SeatRelist.PaymentAuthorization",
        "components": [
          {
            "name": "validAfter",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "validBefore",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "v",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "r",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "s",
            "type": "bytes32",
            "internalType": "bytes32"
          }
        ]
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "activeOfferFor",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "offerId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "approve",
    "inputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "balanceOf",
    "inputs": [
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "buyPrimary",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "purchaseId",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "buyPrimaryWithAuthorization",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "purchaseId",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "authorization",
        "type": "tuple",
        "internalType": "struct SeatRelist.PaymentAuthorization",
        "components": [
          {
            "name": "validAfter",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "validBefore",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "v",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "r",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "s",
            "type": "bytes32",
            "internalType": "bytes32"
          }
        ]
      }
    ],
    "outputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "cancelEvent",
    "inputs": [],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "cancelled",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "categoryName",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "string",
        "internalType": "string"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "checkIn",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "version",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "holder",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "gateEpoch",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "deadline",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "signature",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "checkInClose",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "checkInDigest",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "version",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "holder",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "gate",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "gateEpoch",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "deadline",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "checkInOpen",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "claimRefund",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "eip712Domain",
    "inputs": [],
    "outputs": [
      {
        "name": "fields",
        "type": "bytes1",
        "internalType": "bytes1"
      },
      {
        "name": "name",
        "type": "string",
        "internalType": "string"
      },
      {
        "name": "version",
        "type": "string",
        "internalType": "string"
      },
      {
        "name": "chainId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "verifyingContract",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "salt",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "extensions",
        "type": "uint256[]",
        "internalType": "uint256[]"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "gates",
    "inputs": [
      {
        "name": "gate",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "epoch",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "enabled",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getApproved",
    "inputs": [
      {
        "name": "tokenId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getOffer",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "offer",
        "type": "tuple",
        "internalType": "struct SeatRelist.Offer",
        "components": [
          {
            "name": "buyer",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "id",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "expiresAt",
            "type": "uint64",
            "internalType": "uint64"
          }
        ]
      },
      {
        "name": "active",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getTicket",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct SeatRelist.Ticket",
        "components": [
          {
            "name": "holder",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "ownershipVersion",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "listingId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "lastOfferId",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "tierId",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "listed",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "checkedIn",
            "type": "bool",
            "internalType": "bool"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getTier",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct SeatRelist.Tier",
        "components": [
          {
            "name": "price",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "capacity",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "sold",
            "type": "uint32",
            "internalType": "uint32"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "importIssued",
    "inputs": [
      {
        "name": "batch",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "importTickets",
    "inputs": [
      {
        "name": "rows",
        "type": "tuple[]",
        "internalType": "struct SeatRelist.ImportedTicket[]",
        "components": [
          {
            "name": "holder",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "tierId",
            "type": "uint256",
            "internalType": "uint256"
          }
        ]
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "isApprovedForAll",
    "inputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "listForResale",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "locked",
    "inputs": [
      {
        "name": "tokenId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "maxOfferDuration",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "name",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "string",
        "internalType": "string"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "nextTicketId",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "organizer",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "ownerOf",
    "inputs": [
      {
        "name": "tokenId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "paymentToken",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract IERC20"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "primaryAuthorization",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "purchaseId",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "nonce",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "primaryProceeds",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "primaryPurchaseTicket",
    "inputs": [
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "purchaseId",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "productVersion",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "queueOperator",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "refundClaimed",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "refundableAmount",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "releaseProceeds",
    "inputs": [],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "resaleAuthorization",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "offerId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "nonce",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "seller",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "expiresAt",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "resaleClose",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "reserveOffer",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "listingId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "lastOfferId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "expiresAt",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "reserveStandbyOffer",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "listingId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "lastOfferId",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "expiresAt",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "orderRef",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "authorization",
        "type": "tuple",
        "internalType": "struct SeatRelist.PaymentAuthorization",
        "components": [
          {
            "name": "validAfter",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "validBefore",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "v",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "r",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "s",
            "type": "bytes32",
            "internalType": "bytes32"
          }
        ]
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "revokeStandby",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "orderRef",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "expectedNonce",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "outcome",
        "type": "uint8",
        "internalType": "enum SeatRelist.StandbyRevocation"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "safeTransferFrom",
    "inputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "safeTransferFrom",
    "inputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "",
        "type": "bytes",
        "internalType": "bytes"
      }
    ],
    "outputs": [],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "saleClose",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "serviceFeeBps",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint16",
        "internalType": "uint16"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "serviceFeeRecipient",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "setApprovalForAll",
    "inputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "outputs": [],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "setGate",
    "inputs": [
      {
        "name": "gate",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "enabled",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "setQueueOperator",
    "inputs": [
      {
        "name": "operator",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "standbyAuthorization",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "buyer",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "orderRef",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "nonce",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "revoked",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "supportsInterface",
    "inputs": [
      {
        "name": "interfaceId",
        "type": "bytes4",
        "internalType": "bytes4"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "symbol",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "string",
        "internalType": "string"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "tierCount",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "tokenURI",
    "inputs": [
      {
        "name": "tokenId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "string",
        "internalType": "string"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "transferFrom",
    "inputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "treasury",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "withdrawListing",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "listingId",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "event",
    "name": "Approval",
    "inputs": [
      {
        "name": "owner",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "approved",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "tokenId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "ApprovalForAll",
    "inputs": [
      {
        "name": "owner",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "operator",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "approved",
        "type": "bool",
        "indexed": false,
        "internalType": "bool"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "BatchMetadataUpdate",
    "inputs": [
      {
        "name": "_fromTokenId",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      },
      {
        "name": "_toTokenId",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "EIP712DomainChanged",
    "inputs": [],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "EscrowReleased",
    "inputs": [
      {
        "name": "treasury",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "feeRecipient",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "primaryAmount",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      },
      {
        "name": "importBacking",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      },
      {
        "name": "fee",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "EventCancelled",
    "inputs": [
      {
        "name": "treasury",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "amount",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "GateChanged",
    "inputs": [
      {
        "name": "gate",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "epoch",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      },
      {
        "name": "enabled",
        "type": "bool",
        "indexed": false,
        "internalType": "bool"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "ListingWithdrawn",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "listingId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "Locked",
    "inputs": [
      {
        "name": "tokenId",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "MetadataUpdate",
    "inputs": [
      {
        "name": "_tokenId",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "OfferReserved",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "listingId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "offerId",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      },
      {
        "name": "buyer",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "expiresAt",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "PrimaryPurchased",
    "inputs": [
      {
        "name": "purchaseId",
        "type": "bytes32",
        "indexed": true,
        "internalType": "bytes32"
      },
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "tierId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "buyer",
        "type": "address",
        "indexed": false,
        "internalType": "address"
      },
      {
        "name": "amount",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "QueueOperatorChanged",
    "inputs": [
      {
        "name": "previousOperator",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "newOperator",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "StandbyFilled",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "offerId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "orderRef",
        "type": "bytes32",
        "indexed": true,
        "internalType": "bytes32"
      },
      {
        "name": "buyer",
        "type": "address",
        "indexed": false,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "StandbyRevocationSkipped",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "buyer",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "nonce",
        "type": "bytes32",
        "indexed": true,
        "internalType": "bytes32"
      },
      {
        "name": "outcome",
        "type": "uint8",
        "indexed": false,
        "internalType": "enum SeatRelist.StandbyRevocation"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "StandbyRevoked",
    "inputs": [
      {
        "name": "tierId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "buyer",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "nonce",
        "type": "bytes32",
        "indexed": true,
        "internalType": "bytes32"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "TicketCheckedIn",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "holder",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "gate",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "version",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "TicketImported",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "tierId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "holder",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "TicketListed",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "listingId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "holder",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "TicketRefunded",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "tierId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "holder",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "amount",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "TicketResold",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "offerId",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "seller",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "buyer",
        "type": "address",
        "indexed": false,
        "internalType": "address"
      },
      {
        "name": "amount",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      },
      {
        "name": "newVersion",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "Transfer",
    "inputs": [
      {
        "name": "from",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "to",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "tokenId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "Unlocked",
    "inputs": [
      {
        "name": "tokenId",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "error",
    "name": "ActiveOfferExists",
    "inputs": []
  },
  {
    "type": "error",
    "name": "AlreadyCheckedIn",
    "inputs": []
  },
  {
    "type": "error",
    "name": "BuyerHasActiveOffer",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  },
  {
    "type": "error",
    "name": "CancellationClosed",
    "inputs": []
  },
  {
    "type": "error",
    "name": "CheckInClosed",
    "inputs": []
  },
  {
    "type": "error",
    "name": "EventIsCancelled",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ImportAlreadyIssued",
    "inputs": []
  },
  {
    "type": "error",
    "name": "IncorrectPayment",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidAddress",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidCheckInPermit",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidConfiguration",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidExpiry",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidImportSize",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidPurchaseId",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidShortString",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidTicket",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidTier",
    "inputs": []
  },
  {
    "type": "error",
    "name": "NoProceeds",
    "inputs": []
  },
  {
    "type": "error",
    "name": "OfferUnavailable",
    "inputs": []
  },
  {
    "type": "error",
    "name": "PrimarySaleClosed",
    "inputs": []
  },
  {
    "type": "error",
    "name": "PurchaseAlreadySettled",
    "inputs": [
      {
        "name": "ticketId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  },
  {
    "type": "error",
    "name": "ReentrancyGuardReentrantCall",
    "inputs": []
  },
  {
    "type": "error",
    "name": "RefundUnavailable",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ReleaseTooEarly",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ResaleClosed",
    "inputs": []
  },
  {
    "type": "error",
    "name": "SafeERC20FailedOperation",
    "inputs": [
      {
        "name": "token",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "SoldOut",
    "inputs": []
  },
  {
    "type": "error",
    "name": "StaleListing",
    "inputs": []
  },
  {
    "type": "error",
    "name": "StandbyRevokedByBuyer",
    "inputs": []
  },
  {
    "type": "error",
    "name": "StringTooLong",
    "inputs": [
      {
        "name": "str",
        "type": "string",
        "internalType": "string"
      }
    ]
  },
  {
    "type": "error",
    "name": "TicketAlreadyListed",
    "inputs": []
  },
  {
    "type": "error",
    "name": "TicketLocked",
    "inputs": []
  },
  {
    "type": "error",
    "name": "TierStillAvailable",
    "inputs": []
  },
  {
    "type": "error",
    "name": "Unauthorized",
    "inputs": []
  }
] as const;
export const seatRelistBytecode = "0x6102c06040526001600555348015610015575f5ffd5b506040516167cd3803806167cd83398101604081905261003491610a6f565b604080518082018252600a81526914d9585d14995b1a5cdd60b21b602080830191909152825180840190935260018352603160f81b9083015290610078825f6104b7565b610120526100878160016104b7565b61014052815160208084019190912060e052815190820120610100524660a05261011360e05161010051604080517f8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f60208201529081019290925260608201524660808201523060a08201525f9060c00160405160208183030381529060405280519060200120905090565b60805250503060c052600160025582516001600160a01b03163b1580610144575060208301516001600160a01b0316155b8061015a575060408301516001600160a01b0316155b8061016457508151155b8061017c57504283608001516001600160401b031611155b806101a057508260a001516001600160401b031683608001516001600160401b0316115b806101c457508260c001516001600160401b03168360a001516001600160401b0316115b806101e957508260e001516001600160401b03168360c001516001600160401b031610155b8061020057506101008301516001600160401b0316155b80610217575060408301516001600160a01b031630145b8061022f5750606461ffff1683610160015161ffff16115b80610270575061016083015161ffff161580159061027057506101408301516001600160a01b0316158061027057506101408301516001600160a01b031630145b1561028e5760405163c52a9bd360e01b815260040160405180910390fd5b6101208301516102a09061012c6104e9565b82516001600160a01b039081166101609081526020850151821661018052604085015182166101a05260808501516001600160401b039081166101c05260a086015181166101e05260c086015181166102005260e086015181166102205261010086015116610240528351610260526101408501519091166102805283015161ffff166102a05261012083015160039061033a9082610c77565b505f5b8251811015610462575f83828151811061035957610359610d31565b60200260200101519050805f01515f148061037c5750602081015163ffffffff16155b1561039a5760405163c52a9bd360e01b815260040160405180910390fd5b60408101516103aa9060b46104e9565b604080516060810182528251815260208084015163ffffffff16908201525f91810182905290600e906103de856001610d59565b815260208082019290925260409081015f9081208451815592840151600193840180549584015163ffffffff908116640100000000026001600160401b0319909716921691909117949094179093558301519160149161043f908690610d59565b81526020019081526020015f2090816104589190610c77565b505060010161033d565b5060608301516104719061058d565b5f5b81518110156104ae576104a682828151811061049157610491610d31565b6020026020010151600161063f60201b60201c565b600101610473565b50505050610dec565b5f6020835110156104d2576104cb83610760565b90506104e3565b816104dd8482610c77565b5060ff90505b92915050565b8151829015806104f95750818151115b156105175760405163c52a9bd360e01b815260040160405180910390fd5b5f5b815181101561058757602060f81b82828151811061053957610539610d31565b01602001517fff0000000000000000000000000000000000000000000000000000000000000016101561057f5760405163c52a9bd360e01b815260040160405180910390fd5b600101610519565b50505050565b6001600160a01b03811615806105c657506001600160a01b0381165f908152600c602052604090205468010000000000000000900460ff165b156105e45760405163e6c4247b60e01b815260040160405180910390fd5b6004546040516001600160a01b038084169216907f861f5103d7b54d822706d779734d89e263cbc05d639bbe49b0c3832b233cddad905f90a3600480546001600160a01b0319166001600160a01b0392909216919091179055565b6001600160a01b038216158061066257506004546001600160a01b038381169116145b156106805760405163e6c4247b60e01b815260040160405180910390fd5b6001600160a01b0382165f908152600c6020526040902080548215156801000000000000000090910460ff161515036106b857505050565b805481905f906106d0906001600160401b0316610d6c565b82546101009290920a6001600160401b03818102199093169183160217909155815460ff60401b198116680100000000000000008515159081029182178555604080519385169290941691909117825260208201526001600160a01b038516917fc95e7d1d65a353d2ccb83a11c0d4432d215ca43ccea7e9de743f628f29ce6654910160405180910390a2505050565b5f5f829050601f81511115610793578260405163305a27a960e01b815260040161078a9190610d97565b60405180910390fd5b805161079e82610dc9565b179392505050565b634e487b7160e01b5f52604160045260245ffd5b604051606081016001600160401b03811182821017156107dc576107dc6107a6565b60405290565b60405161018081016001600160401b03811182821017156107dc576107dc6107a6565b604051601f8201601f191681016001600160401b038111828210171561082d5761082d6107a6565b604052919050565b80516001600160a01b038116811461084b575f5ffd5b919050565b80516001600160401b038116811461084b575f5ffd5b5f5b83811015610880578181015183820152602001610868565b50505f910152565b5f82601f830112610897575f5ffd5b81516001600160401b038111156108b0576108b06107a6565b6108c3601f8201601f1916602001610805565b8181528460208386010111156108d7575f5ffd5b6108e8826020830160208701610866565b949350505050565b805161ffff8116811461084b575f5ffd5b5f6001600160401b03821115610919576109196107a6565b5060051b60200190565b5f82601f830112610932575f5ffd5b815161094561094082610901565b610805565b8082825260208201915060208360051b860101925085831115610966575f5ffd5b602085015b83811015610a035780516001600160401b03811115610988575f5ffd5b86016060818903601f1901121561099d575f5ffd5b6109a56107ba565b60208201518152604082015163ffffffff811681146109c2575f5ffd5b602082015260608201516001600160401b038111156109df575f5ffd5b6109ee8a602083860101610888565b6040830152508452506020928301920161096b565b5095945050505050565b5f82601f830112610a1c575f5ffd5b8151610a2a61094082610901565b8082825260208201915060208360051b860101925085831115610a4b575f5ffd5b602085015b83811015610a0357610a6181610835565b835260209283019201610a50565b5f5f5f60608486031215610a81575f5ffd5b83516001600160401b03811115610a96575f5ffd5b84016101808187031215610aa8575f5ffd5b610ab06107e2565b610ab982610835565b8152610ac760208301610835565b6020820152610ad860408301610835565b6040820152610ae960608301610835565b6060820152610afa60808301610850565b6080820152610b0b60a08301610850565b60a0820152610b1c60c08301610850565b60c0820152610b2d60e08301610850565b60e0820152610b3f6101008301610850565b6101008201526101208201516001600160401b03811115610b5e575f5ffd5b610b6a88828501610888565b61012083015250610b7e6101408301610835565b610140820152610b9161016083016108f0565b610160820152602086015190945090506001600160401b03811115610bb4575f5ffd5b610bc086828701610923565b604086015190935090506001600160401b03811115610bdd575f5ffd5b610be986828701610a0d565b9150509250925092565b600181811c90821680610c0757607f821691505b602082108103610c2557634e487b7160e01b5f52602260045260245ffd5b50919050565b601f821115610c7257805f5260205f20601f840160051c81016020851015610c505750805b601f840160051c820191505b81811015610c6f575f8155600101610c5c565b50505b505050565b81516001600160401b03811115610c9057610c906107a6565b610ca481610c9e8454610bf3565b84610c2b565b6020601f821160018114610cd6575f8315610cbf5750848201515b5f19600385901b1c1916600184901b178455610c6f565b5f84815260208120601f198516915b82811015610d055787850151825560209485019460019092019101610ce5565b5084821015610d2257868401515f19600387901b60f8161c191681555b50505050600190811b01905550565b634e487b7160e01b5f52603260045260245ffd5b634e487b7160e01b5f52601160045260245ffd5b808201808211156104e3576104e3610d45565b5f6001600160401b0382166002600160401b03198101610d8e57610d8e610d45565b60010192915050565b602081525f8251806020840152610db5816040850160208701610866565b601f01601f19169190910160400192915050565b80516020808301519190811015610c25575f1960209190910360031b1b16919050565b60805160a05160c05160e05161010051610120516101405161016051610180516101a0516101c0516101e05161020051610220516102405161026051610280516102a05161582d610fa05f395f81816106510152610de901525f81816106f101528181610e260152610ec001525f61086001525f81816109ef015261414001525f818161040501528181611eca0152611fb001525f818161088701528181610d7001528181611e9801526126ed01525f818161078b015281816112c3015281816118960152818161231f01528181612f7a01528181613f6d015261410401525f818161099801528181610cc00152818161102f015261290e01525f818161075101528181610e4a01528181610eea01528181612755015261313101525f818161072a01528181610ff001528181611c270152818161226c01526126ae01525f818161050e01528181612b0501528181612b8201528181612d4f01528181612de401528181612e7d01528181612ec30152818161349a01528181613514015261443701525f6138c901525f61389801525f6149ba01525f61499201525f6148ed01525f61491701525f614941015261582d5ff3fe608060405234801561000f575f5ffd5b50600436106103bf575f3560e01c80637dc379fa116101f5578063cf55928411610114578063e639e264116100a9578063facf880211610079578063facf880214610ab5578063fb6c953714610ad5578063fd203e4a14610add578063feb75dcd14610af0575f5ffd5b8063e639e26414610a4a578063e64ac41214610a5d578063e985e9c514610a70578063efb05a2214610a85575f5ffd5b8063da1a200e116100e4578063da1a200e146109ea578063dc1b00cb14610a11578063e1003ac414610a24578063e53b44d314610a37575f5ffd5b8063cf5592841461096d578063d3deb7c514610980578063d6207c4214610993578063d92ce143146109ba575f5ffd5b8063a3fc0beb1161018a578063b88d4fde1161015a578063b88d4fde14610912578063beb40ab814610920578063c87b56dd14610947578063ce1888a01461095a575f5ffd5b8063a3fc0beb146108c4578063a5e155da146108cc578063aafb9852146108d5578063b45a3c0e146108ff575f5ffd5b806396b55f7d116101c557806396b55f7d1461085b578063972863b7146108825780639a82a09a146108a9578063a22cb465146108b6575f5ffd5b80637dc379fa146107ea57806384b0196e1461080a578063958604fc1461082557806395d89b4114610838575f5ffd5b806346f372b5116102e15780636031a52f1161027657806367c72c2d1161024657806367c72c2d1461078657806370a08231146107ad57806379721f96146107c05780637a0de7c4146107e2575f5ffd5b80636031a52f1461071c578063612032651461072557806361d027b31461074c5780636352211e14610773575f5ffd5b806356ac0cc2116102b157806356ac0cc2146106865780635b7baf64146106d95780635c2d8040146106ec5780635cf3663414610713575f5ffd5b806346f372b5146105e35780634d4f454b146105f65780634f062c5a14610609578063529c55141461064c575f5ffd5b806327a002e311610357578063421a46ae11610327578063421a46ae1461054357806342842e0e146104a8578063448d54b6146105655780634579268a1461058d575f5ffd5b806327a002e3146104b65780632936df29146104be5780633013ce291461050957806341058e2b14610530575f5ffd5b8063095ea7b311610392578063095ea7b31461046a5780630c69947c1461047f5780631db8700b146104a057806323b872dd146104a8575f5ffd5b806301ffc9a7146103c357806306fdde03146103eb57806307433f3014610400578063081812fc1461043f575b5f5ffd5b6103d66103d1366004614ba2565b610b03565b60405190151581526020015b60405180910390f35b6103f3610b8a565b6040516103e29190614c16565b6104277f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160401b0390911681526020016103e2565b61045261044d366004614c28565b610c16565b6040516001600160a01b0390911681526020016103e2565b61047d610478366004614c55565b610c28565b005b61049261048d366004614c93565b610c41565b6040519081526020016103e2565b61047d610d42565b61047d610478366004614cd8565b610492600581565b6104d16104cc366004614d28565b610f27565b6040516103e2949392919093845260208401929092526001600160a01b031660408301526001600160401b0316606082015260800190565b6104527f000000000000000000000000000000000000000000000000000000000000000081565b61047d61053e366004614d61565b610fb9565b6103d6610551366004614c28565b600d6020525f908152604090205460ff1681565b610578610573366004614dd0565b6111f1565b604080519283526020830191909152016103e2565b6105a061059b366004614c28565b611215565b6040805183516001600160a01b031681526020808501516001600160401b03908116918301919091529382015190931690830152151560608201526080016103e2565b61047d6105f1366004614c28565b61129d565b61047d610604366004614df2565b61146b565b61061c610617366004614c28565b611522565b604080518251815260208084015163ffffffff9081169183019190915292820151909216908201526060016103e2565b6106737f000000000000000000000000000000000000000000000000000000000000000081565b60405161ffff90911681526020016103e2565b6106ba610694366004614e1c565b600c6020525f90815260409020546001600160401b03811690600160401b900460ff1682565b604080516001600160401b0390931683529015156020830152016103e2565b61047d6106e7366004614c28565b61157c565b6104527f000000000000000000000000000000000000000000000000000000000000000081565b61049260075481565b61049260055481565b6104527f000000000000000000000000000000000000000000000000000000000000000081565b6104527f000000000000000000000000000000000000000000000000000000000000000081565b610452610781366004614c28565b611712565b6104277f000000000000000000000000000000000000000000000000000000000000000081565b6104926107bb366004614e1c565b61172c565b6103d66107ce366004614c28565b60096020525f908152604090205460ff1681565b610673606481565b6107fd6107f8366004614c28565b61176f565b6040516103e29190614e35565b61081261182e565b6040516103e29796959493929190614eb1565b61047d610833366004614df2565b611870565b6103f36040518060400160405280600481526020016314d1505560e21b81525081565b6104927f000000000000000000000000000000000000000000000000000000000000000081565b6104277f000000000000000000000000000000000000000000000000000000000000000081565b6006546103d69060ff1681565b61047d610478366004614f47565b610492603281565b61049260085481565b6104926108e3366004614c55565b600b60209081525f928352604080842090915290825290205481565b6103d661090d366004614c28565b611a20565b61047d610478366004614fbd565b6104927f8a31fb55f72b8b07923931e0fb116511a7aba49d82105a40974484b585b2ff6681565b6103f3610955366004614c28565b611a33565b61047d610968366004614f47565b611c1c565b61049261097b366004615026565b611c6e565b6103f361098e366004614c28565b611cc1565b6104277f000000000000000000000000000000000000000000000000000000000000000081565b6109cd6109c8366004615046565b611d68565b604080519283526001600160401b039091166020830152016103e2565b6104277f000000000000000000000000000000000000000000000000000000000000000081565b61047d610a1f366004615067565b611e1d565b61047d610a323660046150f0565b6120fd565b61047d610a45366004614e1c565b612261565b61047d610a58366004615122565b6122b2565b61047d610a6b366004615197565b6124a9565b6103d6610a7e3660046151f1565b5f92915050565b610a98610a93366004614dd0565b6124e2565b6040805193845260208401929092521515908201526060016103e2565b610ac8610ac3366004615219565b6125a6565b6040516103e29190615256565b61047d612677565b600454610452906001600160a01b031681565b610492610afe36600461527c565b61280b565b5f6001600160e01b031982166301ffc9a760e01b1480610b3357506001600160e01b031982166380ac58cd60e01b145b80610b4e57506001600160e01b03198216635b5e139f60e01b145b80610b6957506001600160e01b03198216635a2d1e0760e11b145b80610b845750632483248360e11b6001600160e01b03198316145b92915050565b60038054610b97906152e5565b80601f0160208091040260200160405190810160405280929190818152602001828054610bc3906152e5565b8015610c0e5780601f10610be557610100808354040283529160200191610c0e565b820191905f5260205f20905b815481529060010190602001808311610bf157829003601f168201915b505050505081565b5f610c20826128a1565b505f92915050565b604051631c7549bf60e21b815260040160405180910390fd5b5f610c4a6128e2565b60065460ff1615610c6e5760405163349bd75960e21b815260040160405180910390fd5b5f610c7a86868661290a565b9092509050610c8f6040840160208501615317565b6001600160401b0316610ca56020850185615317565b6001600160401b0316101580610cfb57506001600160401b037f000000000000000000000000000000000000000000000000000000000000000016610cf06040850160208601615317565b6001600160401b0316115b15610d185760405162d36c8560e81b815260040160405180910390fd5b610d2f8482610d2989888a87612a71565b86612aee565b50610d3a6001600255565b949350505050565b610d4a6128e2565b60065460ff1615610d6e5760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316421015610db85760405163e1353c3d60e01b815260040160405180910390fd5b6007545f819003610ddc5760405163c4d8fa8760e01b815260040160405180910390fd5b6008545f610e118261ffff7f000000000000000000000000000000000000000000000000000000000000000016612710612c88565b5f600781905560085590506001600160a01b037f00000000000000000000000000000000000000000000000000000000000000008116907f0000000000000000000000000000000000000000000000000000000000000000167f2f14a6f471518a328584d17ee2c75541c5a1646b6ce767a362c2ad5198f7856c84610e968188615344565b604080519283526020830191909152810185905260600160405180910390a38015610ee557610ee57f000000000000000000000000000000000000000000000000000000000000000082612d38565b610f187f0000000000000000000000000000000000000000000000000000000000000000610f138386615344565b612d38565b505050610f256001600255565b565b6006545f9081908190819060ff1615610f535760405163349bd75960e21b815260040160405180910390fd5b5f5f610f60898989612f5d565b60028201545f908152600e6020526040902054825460018401549198506001600160a01b031696509193509150610fa5908a906001600160401b03168a8a888a6130ac565b955080604001519250505093509350935093565b610fc16128e2565b60065460ff1615610fe55760405163349bd75960e21b815260040160405180910390fd5b336001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000161461102d576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642106110765760405163bf17eae760e01b815260040160405180910390fd5b8015806110835750603281115b156110a1576040516324ddcad760e01b815260040160405180910390fd5b5f82826040516020016110b5929190615357565b60408051601f1981840301815291815281516020928301205f818152600d90935291205490915060ff16156110fd57604051636517d83f60e01b815260040160405180910390fd5b5f818152600d60205260408120805460ff19166001179055805b838110156111bf5736858583818110611132576111326153ab565b6040029190910191505f905080611158602084018035906111539086614e1c565b61311c565b909250905061116781866153bf565b94506111766020840184614e1c565b6001600160a01b03168360200135837f5994ae4ccb110fc8ee24a0c788da1817a78c51bab7480a644bbaf10035ce804f60405160405180910390a4505050806001019050611117565b508060075f8282546111d191906153bf565b909155506111e190503082613479565b50506111ed6001600255565b5050565b5f5f6111fc8561354c565b54905061120b85858584612a71565b9150935093915050565b604080516060810182525f808252602082018190529181018290529061123a83613587565b505f83815260106020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091529150611296826135bc565b9050915091565b60065460ff16156112c15760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316421061130a576040516334d4410d60e11b815260040160405180910390fd5b5f61131482613587565b80549091506001600160a01b03163314611340576040516282b42960e81b815260040160405180910390fd5b6003810154610100900460ff161561136b57604051630c98289f60e41b815260040160405180910390fd5b600381015460ff161561139157604051635396457d60e11b815260040160405180910390fd5b60028101545f908152600e60205260409020600181015463ffffffff8082166401000000009092041610156113dc576040516001626862fd60e11b0319815260040160405180910390fd5b6001820180545f906113f6906001600160401b03166153d2565b82546101009290920a6001600160401b0381810219909316918316021790915560038301805460ff191660019081179091558354908401546040516001600160a01b0390921692169085907f460f7ded6e1fff023ba2ae589e779f7bc4d0b0b310860c985f372f4b8e5c7242905f90a4505050565b6114736128e2565b60065460ff16156114975760405163349bd75960e21b815260040160405180910390fd5b5f6114a3838333612f5d565b5090505f5f5f6114b48685336135f4565b925092509250826001600160a01b0316856001600160401b0316877f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f338686604051611502939291906153fc565b60405180910390a46115148383613479565b505050506111ed6001600255565b604080516060810182525f80825260208201819052918101919091526115478261354c565b604080516060810182528254815260019092015463ffffffff8082166020850152640100000000909104169082015292915050565b6115846128e2565b5f61158e82613587565b80549091506001600160a01b031633146115ba576040516282b42960e81b815260040160405180910390fd5b60065460ff1615806115d957505f8281526009602052604090205460ff165b156115f757604051631546903760e21b815260040160405180910390fd5b5f828152600960209081526040808320805460ff1916600117905560028401548352600e9091528120546007805491928392611634908490615344565b9091555050335f908152600a60205260408120805490919061165590615426565b90915550600382015460ff16156116825760038201805460ff19169055600282015461168290849061375b565b60405183905f9033907fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef908390a4336001600160a01b03168260020154847fc4a278eade19ee5ff400a2c18440a184fceff74394c2abf31f62d18a394697f1846040516116f191815260200190565b60405180910390a46117033382612d38565b505061170f6001600255565b50565b5f61171c826128a1565b546001600160a01b031692915050565b5f6001600160a01b0382166117545760405163e6c4247b60e01b815260040160405180910390fd5b506001600160a01b03165f908152600a602052604090205490565b6040805160e0810182525f80825260208201819052918101829052606081018290526080810182905260a0810182905260c08101919091526117b082613587565b6040805160e08101825282546001600160a01b03811682526001600160401b03600160a01b90910481166020830152600184015480821693830193909352600160401b90920490911660608201526002820154608082015260039091015460ff808216151560a084015261010090910416151560c082015292915050565b5f6060805f5f5f606061183f613891565b6118476138c2565b604080515f80825260208201909252600f60f81b9b939a50919850469750309650945092509050565b60065460ff16156118945760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642106118dd576040516334d4410d60e11b815260040160405180910390fd5b5f6118e783613587565b80549091506001600160a01b03163314611913576040516282b42960e81b815260040160405180910390fd5b600381015460ff161580611937575060018101546001600160401b03838116911614155b15611955576040516312c674a560e21b815260040160405180910390fd5b5f83815260106020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091526119ae906135bc565b156119cc5760405163cfd753af60e01b815260040160405180910390fd5b6119da83826002015461375b565b60038101805460ff191690556040516001600160401b0383169084907ff13b60fd3df4a0b68bdd84c1e4a2d7b9d13fe0ed67df0a38bb29c71a190ec299905f90a3505050565b5f611a2a826128a1565b50600192915050565b60605f611a3f836128a1565b90505f611ad360038054611a52906152e5565b80601f0160208091040260200160405190810160405280929190818152602001828054611a7e906152e5565b8015611ac95780601f10611aa057610100808354040283529160200191611ac9565b820191905f5260205f20905b815481529060010190602001808311611aac57829003601f168201915b50505050506138ef565b90505f611af960145f856002015481526020019081526020015f208054611a52906152e5565b90505f611b0586613b40565b6006549091505f9060ff16611b71576003850154610100900460ff16611b495760405180604001604052806006815260200165125cdcdd595960d21b815250611b94565b6040518060400160405280600a81526020016921b432b1b5b2b21034b760b11b815250611b94565b6040518060400160405280600981526020016810d85b98d95b1b195960ba1b8152505b90505f84838686604051602001611bae949392919061546a565b60405160208183030381529060405290505f818484604051602001611bd5939291906155ab565b6040516020818303038152906040529050611bef81613bcf565b604051602001611bff919061566f565b604051602081830303815290604052975050505050505050919050565b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614611c64576040516282b42960e81b815260040160405180910390fd5b6111ed8282613bf5565b5f611c776128e2565b60065460ff1615611c9b5760405163349bd75960e21b815260040160405180910390fd5b5f611ca784843361290a565b9092509050611cb63082613479565b50610b846001600255565b6060611ccc8261354c565b505f8281526014602052604090208054611ce5906152e5565b80601f0160208091040260200160405190810160405280929190818152602001828054611d11906152e5565b8015611d5c5780601f10611d3357610100808354040283529160200191611d5c565b820191905f5260205f20905b815481529060010190602001808311611d3f57829003601f168201915b50505050509050919050565b5f8281526011602090815260408083206001600160a01b0380861685529083528184208251808401845281548082526001928301546001600160401b0390811683880190815291885260108752858820865160608101885281549687168152600160a01b909604821697860188905290930154831694840194909452925185949116148015611dfb5750611dfb816135bc565b15611e13575080516020909101519092509050611e16565b50505b9250929050565b60065460ff1615611e415760405163349bd75960e21b815260040160405180910390fd5b335f908152600c60209081526040918290208251808401909352546001600160401b0381168352600160401b900460ff161515908201819052611e96576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316421080611ef657507f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210155b15611f1457604051636d5bae9d60e11b815260040160405180910390fd5b5f611f1e89613587565b6003810154909150610100900460ff1615611f4c57604051630c98289f60e41b815260040160405180910390fd5b80546001600160401b03898116600160a01b90920416141580611f7c575080546001600160a01b03888116911614155b80611f94575081516001600160401b03878116911614155b80611fa8575042856001600160401b031611155b80611fe457507f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316856001600160401b0316115b1561200257604051639de9b19560e01b815260040160405180910390fd5b5f6120118a8a8a338b8b61280b565b905061201f88828787613d11565b61203c57604051639de9b19560e01b815260040160405180910390fd5b60038201805461ff001981166101001790915560ff16156120735760038201805460ff191690556002820154612073908b9061375b565b6040516001600160401b038a16815233906001600160a01b038a16908c907fad4bf491589cb89dc790512c70285300b4da67eb0280d61c2befa670feea8a989060200160405180910390a46040518a81527ff8e1a15aba9398e019f0b49df1a4fde98ee17ae345cb5f6b5e2c27f5033e8ce79060200160405180910390a150505050505050505050565b6121056128e2565b60065460ff16156121295760405163349bd75960e21b815260040160405180910390fd5b5f5f612136868686612f5d565b9150915080604001516001600160401b031683602001602081019061215b9190615317565b6001600160401b0316118061219d575061217b6040840160208501615317565b6001600160401b03166121916020850185615317565b6001600160401b031610155b156121ba5760405162d36c8560e81b815260040160405180910390fd5b60018201546001600160401b03165f80806121d68a878a6135f4565b9250925092505f6121eb8b868c8c88886130ac565b9050836001600160a01b03168a6001600160401b03168c7f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f8c8787604051612235939291906153fc565b60405180910390a461224a898585848c613e7c565b5050505050505061225b6001600255565b50505050565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146122a9576040516282b42960e81b815260040160405180910390fd5b61170f81613e92565b6122ba6128e2565b60065460ff16156122de5760405163349bd75960e21b815260040160405180910390fd5b6122ee6040820160208301615317565b6001600160401b03166123046020830183615317565b6001600160401b031610158061235a57506001600160401b037f00000000000000000000000000000000000000000000000000000000000000001661234f6040830160208401615317565b6001600160401b0316115b156123775760405162d36c8560e81b815260040160405180910390fd5b5f6123858888888888613f3f565b5f898152600f6020526040812060028101549293509181906123a89089886124e2565b925050915080156123cc57604051637355262760e11b815260040160405180910390fd5b5f5f5f6123da8e878d6135f4565b925092509250826001600160a01b0316876001600160401b03168f7f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f8e8686604051612428939291906153fc565b60405180910390a488876001600160401b03168f7f37138513b4db3095ea5cc05560a4443926f3a93243d7741c7ddedf32f515baac8e60405161247a91906001600160a01b0391909116815260200190565b60405180910390a461248f8b8484888c613e7c565b505050505050506124a06001600255565b50505050505050565b60065460ff16156124cd5760405163349bd75960e21b815260040160405180910390fd5b6124da8585858585613f3f565b505050505050565b5f5f5f6124ee8661354c565b545f8781526012602090815260408083206001600160a01b03999099168084529882528083205481517f143b69d7c255b13e7016d3eb763547cc7359a68150de47f13dc1a58bc4fe472c818501524681840152306060820152608081019b909b5260a08b019990995260c08a0184905260e08a0198909852610100808a01979097528751808a0390970187526101209098018752855195880195909520808652601390975294909320549495939460ff169392505050565b5f5f5f6125b48633876124e2565b925050915083821415806125c55750805b15612627578382036125d85760016125db565b60025b925083336001600160a01b0316877f269a61a3a5522314b354d7237506f170457d1bb295727fe0e90213d9e2957b53866040516126189190615256565b60405180910390a45050612670565b5f82815260136020526040808220805460ff19166001179055518591339189917fa1a5efd76c1326e947eea4774c8c4103366844d61f25687683564b5c1cdb47bb91a45f925050505b9392505050565b61267f6128e2565b60065460ff16156126a35760405163349bd75960e21b815260040160405180910390fd5b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146126eb576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642106127345760405163e732788160e01b815260040160405180910390fd5b6006805460ff191660011790555f6008556007546040516001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016917fe5cc25d76d9d49a22aead69155bab2aa1a014ef127061c945168d9b46036cb25916127a491815260200190565b60405180910390a260016005541115612801577f6bd5c950a8d8df17f772f5af37cb3655737899cbf903264b9795592da439661c6001806005546127e89190615344565b6040805192835260208301919091520160405180910390a15b610f256001600255565b604080517f8a31fb55f72b8b07923931e0fb116511a7aba49d82105a40974484b585b2ff6660208201529081018790526001600160401b0380871660608301526001600160a01b038087166080840152851660a083015280841660c0830152821660e08201525f906128969061010001604051602081830303815290604052805190602001206143ea565b979650505050505050565b5f6128ab82613587565b5f8381526009602052604090205490915060ff16156128dd576040516319a1b6d960e21b815260040160405180910390fd5b919050565b600280540361290457604051633ee5aeb560e01b815260040160405180910390fd5b60028055565b5f5f7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642106129555760405163bf17eae760e01b815260040160405180910390fd5b83612973576040516304ad577760e41b815260040160405180910390fd5b6001600160a01b0383165f908152600b6020908152604080832087845290915290205480156129bd576040516380c6cf0d60e01b8152600481018290526024015b60405180910390fd5b6129c7868561311c565b6001600160a01b0386165f908152600b602090815260408083208a84529091528120839055600880549396509194508492612a039084906153bf565b925050819055508160075f828254612a1b91906153bf565b9091555050604080516001600160a01b0386168152602081018490528791859188917f93a7d8641d35721c08cfad2004d4bcefcd786e9d0fd21f541279698c39c114f7910160405180910390a450935093915050565b604080517fc75998eb32d71ec81410388aaf54505607d021b968acf12384ec22966595522a602080830191909152468284015230606083015260808201969096526001600160a01b039490941660a085015260c084019290925260e080840191909152815180840390910181526101009092019052805191012090565b6040516370a0823160e01b81523060048201525f907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906370a0823190602401602060405180830381865afa158015612b52573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190612b7691906156b3565b90506001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001663ef55bec6863087612bb76020880188615317565b612bc76040890160208a01615317565b89612bd860608b0160408c016156ca565b6040516001600160e01b031960e08a901b1681526001600160a01b03978816600482015296909516602487015260448601939093526001600160401b03918216606486015216608484015260a483015260ff1660c4820152606085013560e48201526080850135610104820152610124015f604051808303815f87803b158015612c60575f5ffd5b505af1158015612c72573d5f5f3e3d5ffd5b50505050612c81308286614416565b5050505050565b5f5f5f612c9586866144d9565b91509150815f03612cb957838181612caf57612caf6156ea565b0492505050612670565b818411612cd057612cd060038515026011186144f5565b5f848688095f868103871696879004966002600389028118808a02820302808a02820302808a02820302808a02820302808a02820302808a02909103029181900381900460010185841190960395909502919093039390930492909217029150509392505050565b6040516370a0823160e01b81523060048201525f907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906370a0823190602401602060405180830381865afa158015612d9c573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190612dc091906156b3565b6040516370a0823160e01b81526001600160a01b0385811660048301529192505f917f000000000000000000000000000000000000000000000000000000000000000016906370a0823190602401602060405180830381865afa158015612e29573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190612e4d91906156b3565b905082821015612e705760405163569e8c1160e01b815260040160405180910390fd5b612ea46001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000168585614506565b612eae8383615344565b6040516370a0823160e01b81523060048201527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906370a0823190602401602060405180830381865afa158015612f10573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190612f3491906156b3565b14612f525760405163569e8c1160e01b815260040160405180910390fd5b61225b848285614416565b604080516060810182525f808252602082018190529181018290527f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210612fc1576040516334d4410d60e11b815260040160405180910390fd5b612fca85613587565b5f86815260106020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091526003820154919350915060ff1615806130495750836001600160401b031681602001516001600160401b031614155b8061305a5750613058816135bc565b155b15613078576040516305c934c360e01b815260040160405180910390fd5b80516001600160a01b038481169116146130a4576040516282b42960e81b815260040160405180910390fd5b935093915050565b6040805146602080830191909152308284015260608201989098526001600160401b0396871660808201529490951660a08501526001600160a01b0392831660c0850152911660e08301526101008083019190915282518083039091018152610120909101909152805191012090565b5f806001600160a01b038316158061316557507f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316836001600160a01b0316145b8061317857506001600160a01b03831630145b156131965760405163e6c4247b60e01b815260040160405180910390fd5b5f6131a08561354c565b600181015490915063ffffffff80821664010000000090920416036131d8576040516352df9fe560e01b815260040160405180910390fd5b8054600182018054919350906004906131fe90640100000000900463ffffffff166156fe565b91906101000a81548163ffffffff021916908363ffffffff16021790555060055f81548092919061322e90615719565b9190505592506040518060e00160405280856001600160a01b0316815260200160016001600160401b031681526020015f6001600160401b031681526020015f6001600160401b031681526020018681526020015f151581526020015f1515815250600f5f8581526020019081526020015f205f820151815f015f6101000a8154816001600160a01b0302191690836001600160a01b031602179055506020820151815f0160146101000a8154816001600160401b0302191690836001600160401b031602179055506040820151816001015f6101000a8154816001600160401b0302191690836001600160401b0316021790555060608201518160010160086101000a8154816001600160401b0302191690836001600160401b031602179055506080820151816002015560a0820151816003015f6101000a81548160ff02191690831515021790555060c08201518160030160016101000a81548160ff02191690831515021790555090505060125f8681526020019081526020015f205f856001600160a01b03166001600160a01b031681526020019081526020015f205f81546133da90615719565b909155506001600160a01b0384165f908152600a60205260408120805490919061340390615719565b9091555060405183906001600160a01b038616905f907fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef908290a46040518381527f032bc66be43dbccb7487781d168eb7bda224628a3b2c3388bdf69b532a3a16119060200160405180910390a1509250929050565b6040516370a0823160e01b81526001600160a01b0383811660048301525f917f0000000000000000000000000000000000000000000000000000000000000000909116906370a0823190602401602060405180830381865afa1580156134e1573d5f5f3e3d5ffd5b505050506040513d601f19601f8201168201806040525081019061350591906156b3565b905061353c6001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016338585614565565b613547838284614416565b505050565b5f818152600e602052604081206001810154909163ffffffff90911690036128dd5760405163e142361760e01b815260040160405180910390fd5b5f818152600f6020526040902080546001600160a01b03166128dd576040516319a1b6d960e21b815260040160405180910390fd5b6006545f9060ff161580156135da575081516001600160a01b031615155b8015610b84575050604001516001600160401b0316421090565b815460028301545f818152600e60205260408120546001600160a01b03909316929161362190879061375b565b84546001600160a01b0319166001600160a01b0385811691909117865583165f908152600a60205260408120805490919061365b90615426565b909155506001600160a01b0384165f908152600a60205260408120805490919061368490615719565b9091555060028501545f9081526012602090815260408083206001600160a01b0388168452909152812080549091906136bc90615719565b9091555060038501805460ff19169055845485906014906136ec90600160a01b90046001600160401b03166153d2565b91906101000a8154816001600160401b0302191690836001600160401b031602179055905085846001600160a01b0316846001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef60405160405180910390a493509350939050565b5f82815260106020908152604091829020825160608101845281546001600160a01b0381168083526001600160401b03600160a01b909204821694830194909452600190920154909116928101929092526137b557505050565b5f82815260116020908152604080832084516001600160a01b03168452825291829020825180840190935280548084526001909101546001600160401b03169183019190915284148015613822575081602001516001600160401b031681602001516001600160401b0316145b1561385f575f83815260116020908152604080832085516001600160a01b031684529091528120908155600101805467ffffffffffffffff191690555b5050505f90815260106020526040902080546001600160e01b0319168155600101805467ffffffffffffffff19169055565b60606138bd7f00000000000000000000000000000000000000000000000000000000000000005f61459e565b905090565b60606138bd7f0000000000000000000000000000000000000000000000000000000000000000600161459e565b805160609082905f90613903906002615731565b6001600160401b0381111561391a5761391a61543b565b6040519080825280601f01601f191660200182016040528015613944576020820181803683370190505b5090505f805b8351811015613b29575f6139618583016020015190565b90506b100000000000000400003700600160f883901c1b1615613aeb57601760fa1b848461398e81615719565b9550815181106139a0576139a06153ab565b60200101906001600160f81b03191690815f1a9053506001600160f81b03198116600160fb1b03613a0857603160f91b84846139db81615719565b9550815181106139ed576139ed6153ab565b60200101906001600160f81b03191690815f1a905350613b20565b6001600160f81b03198116600960f81b03613a2d57601d60fa1b84846139db81615719565b6001600160f81b03198116600560f91b03613a5257603760f91b84846139db81615719565b6001600160f81b03198116600360fa1b03613a7757603360f91b84846139db81615719565b6001600160f81b03198116600d60f81b03613a9c57603960f91b84846139db81615719565b6001600160f81b03198116601760fa1b03613ac157601760fa1b84846139db81615719565b6001600160f81b03198116601160f91b03613ae657601160f91b84846139db81615719565b613b20565b808484613af781615719565b955081518110613b0957613b096153ab565b60200101906001600160f81b03191690815f1a9053505b5060010161394a565b50808252603f01601f191681016040529392505050565b60605f613b4c83614647565b60010190505f816001600160401b03811115613b6a57613b6a61543b565b6040519080825280601f01601f191660200182016040528015613b94576020820181803683370190505b5090508181016020015b5f19016f181899199a1a9b1b9c1cb0b131b232b360811b600a86061a8153600a8504945084613b9e57509392505050565b6060610b84826040518060600160405280604081526020016157b860409139600161471e565b6001600160a01b0382161580613c1857506004546001600160a01b038381169116145b15613c365760405163e6c4247b60e01b815260040160405180910390fd5b6001600160a01b0382165f908152600c602052604090208054821515600160401b90910460ff16151503613c6957505050565b805481905f90613c81906001600160401b03166153d2565b82546101009290920a6001600160401b03818102199093169183160217909155815468ff0000000000000000198116600160401b8515159081029182178555604080519385169290941691909117825260208201526001600160a01b038516917fc95e7d1d65a353d2ccb83a11c0d4432d215ca43ccea7e9de743f628f29ce6654910160405180910390a2505050565b5f846001600160a01b03163b5f03613da4575f5f613d648686868080601f0160208091040260200160405190810160405280939291908181526020018383808284375f9201919091525061489892505050565b5090925090505f816003811115613d7d57613d7d615242565b148015613d9b5750866001600160a01b0316826001600160a01b0316145b92505050610d3a565b5f5f866001600160a01b0316868686604051602401613dc593929190615748565b60408051601f198184030181529181526020820180516001600160e01b0316630b135d3f60e11b17905251613dfa919061577d565b5f60405180830381855afa9150503d805f8114613e32576040519150601f19603f3d011682016040523d82523d5f602084013e613e37565b606091505b5091509150818015613e4b57506020815110155b801561289657508051630b135d3f60e11b90613e7090830160209081019084016156b3565b14979650505050505050565b613e8885848484612aee565b612c818484612d38565b6001600160a01b0381161580613ec657506001600160a01b0381165f908152600c6020526040902054600160401b900460ff165b15613ee45760405163e6c4247b60e01b815260040160405180910390fd5b6004546040516001600160a01b038084169216907f861f5103d7b54d822706d779734d89e263cbc05d639bbe49b0c3832b233cddad905f90a3600480546001600160a01b0319166001600160a01b0392909216919091179055565b6004545f906001600160a01b03163314613f6b576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210613fb4576040516334d4410d60e11b815260040160405180910390fd5b5f613fbe87613587565b600381015490915060ff161580613fe5575060018101546001600160401b03878116911614155b80614007575060018101546001600160401b03868116600160401b9092041614155b15614025576040516312c674a560e21b815260040160405180910390fd5b5f87815260106020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b9091048116938201939093526001909101549091169181019190915261407e906135bc565b1561409c5760405163cfd753af60e01b815260040160405180910390fd5b6001600160a01b03841615806140be575080546001600160a01b038581169116145b806140d157506001600160a01b03841630145b156140ef5760405163e6c4247b60e01b815260040160405180910390fd5b42836001600160401b031611158061413857507f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316836001600160401b0316115b8061417f57507f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642846001600160401b031661417d9190615344565b115b1561419c5760405162d36c8560e81b815260040160405180910390fd5b5f6141ab826002015486611d68565b50905080156141d057604051636f1c5a3760e01b8152600481018290526024016129b4565b6141de88836002015461375b565b60018201805460089061420090600160401b90046001600160401b03166153d2565b91906101000a8154816001600160401b0302191690836001600160401b03160217905592506040518060600160405280866001600160a01b03168152602001846001600160401b03168152602001856001600160401b031681525060105f8a81526020019081526020015f205f820151815f015f6101000a8154816001600160a01b0302191690836001600160a01b031602179055506020820151815f0160146101000a8154816001600160401b0302191690836001600160401b031602179055506040820151816001015f6101000a8154816001600160401b0302191690836001600160401b031602179055509050506040518060400160405280898152602001846001600160401b031681525060115f846002015481526020019081526020015f205f876001600160a01b03166001600160a01b031681526020019081526020015f205f820151815f01556020820151816001015f6101000a8154816001600160401b0302191690836001600160401b03160217905550905050846001600160a01b0316876001600160401b0316897f1fce56e407456b8a2f80eee9209b80b94da1ba65965954a0094bc7bba351d32a86886040516143d79291906001600160401b0392831681529116602082015260400190565b60405180910390a4505095945050505050565b5f610b846143f66148e1565b8360405161190160f01b8152600281019290925260228201526042902090565b6040516370a0823160e01b81526001600160a01b0384811660048301525f917f0000000000000000000000000000000000000000000000000000000000000000909116906370a0823190602401602060405180830381865afa15801561447e573d5f5f3e3d5ffd5b505050506040513d601f19601f820116820180604052508101906144a291906156b3565b9050828110806144bb5750816144b88483615344565b14155b1561225b5760405163569e8c1160e01b815260040160405180910390fd5b5f805f1983850993909202808410938190039390930393915050565b634e487b715f52806020526024601cfd5b6040516001600160a01b0383811660248301526044820183905261354791859182169063a9059cbb906064015b604051602081830303815290604052915060e01b6020820180516001600160e01b038381831617835250505050614a0a565b6040516001600160a01b03848116602483015283811660448301526064820183905261225b9186918216906323b872dd90608401614533565b606060ff83146145b8576145b183614a76565b9050610b84565b8180546145c4906152e5565b80601f01602080910402602001604051908101604052809291908181526020018280546145f0906152e5565b801561463b5780601f106146125761010080835404028352916020019161463b565b820191905f5260205f20905b81548152906001019060200180831161461e57829003601f168201915b50505050509050610b84565b5f8072184f03e93ff9f4daa797ed6e38ed64bf6a1f0160401b83106146855772184f03e93ff9f4daa797ed6e38ed64bf6a1f0160401b830492506040015b6d04ee2d6d415b85acef810000000083106146b1576d04ee2d6d415b85acef8100000000830492506020015b662386f26fc1000083106146cf57662386f26fc10000830492506010015b6305f5e10083106146e7576305f5e100830492506008015b61271083106146fb57612710830492506004015b6064831061470d576064830492506002015b600a8310610b845760010192915050565b606083515f0361473c575060408051602081019091525f8152612670565b5f8261476c576003855160046147529190615731565b61475d9060026153bf565b6147679190615798565b614791565b60038551600261477c91906153bf565b6147869190615798565b614791906004615731565b90505f816001600160401b038111156147ac576147ac61543b565b6040519080825280601f01601f1916602001820160405280156147d6576020820181803683370190505b509050600185016020820187885189016020810180515f82525b8284101561484b576003840193508351603f8160121c168701518653600186019550603f81600c1c168701518653600186019550603f8160061c168701518653600186019550603f81168701518653506001850194506147f0565b90525050851561488c5760038851066001811461486f57600281146148825761488a565b603d6001830353603d600283035361488a565b603d60018303535b505b50909695505050505050565b5f5f5f83516041036148cf576020840151604085015160608601515f1a6148c188828585614ab3565b9550955095505050506148da565b505081515f91506002905b9250925092565b5f306001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614801561493957507f000000000000000000000000000000000000000000000000000000000000000046145b1561496357507f000000000000000000000000000000000000000000000000000000000000000090565b6138bd604080517f8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f60208201527f0000000000000000000000000000000000000000000000000000000000000000918101919091527f000000000000000000000000000000000000000000000000000000000000000060608201524660808201523060a08201525f9060c00160405160208183030381529060405280519060200120905090565b5f5f60205f8451602086015f885af180614a29576040513d5f823e3d81fd5b50505f513d91508115614a40578060011415614a4d565b6001600160a01b0384163b155b1561225b57604051635274afe760e01b81526001600160a01b03851660048201526024016129b4565b60605f614a8283614b7b565b6040805160208082528183019092529192505f91906020820181803683375050509182525060208101929092525090565b5f80807f7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0841115614aec57505f91506003905082614b71565b604080515f808252602082018084528a905260ff891692820192909252606081018790526080810186905260019060a0016020604051602081039080840390855afa158015614b3d573d5f5f3e3d5ffd5b5050604051601f1901519150506001600160a01b038116614b6857505f925060019150829050614b71565b92505f91508190505b9450945094915050565b5f60ff8216601f811115610b8457604051632cd44ac360e21b815260040160405180910390fd5b5f60208284031215614bb2575f5ffd5b81356001600160e01b031981168114612670575f5ffd5b5f5b83811015614be3578181015183820152602001614bcb565b50505f910152565b5f8151808452614c02816020860160208601614bc9565b601f01601f19169290920160200192915050565b602081525f6126706020830184614beb565b5f60208284031215614c38575f5ffd5b5035919050565b80356001600160a01b03811681146128dd575f5ffd5b5f5f60408385031215614c66575f5ffd5b614c6f83614c3f565b946020939093013593505050565b5f60a08284031215614c8d575f5ffd5b50919050565b5f5f5f5f6101008587031215614ca7575f5ffd5b8435935060208501359250614cbe60408601614c3f565b9150614ccd8660608701614c7d565b905092959194509250565b5f5f5f60608486031215614cea575f5ffd5b614cf384614c3f565b9250614d0160208501614c3f565b929592945050506040919091013590565b80356001600160401b03811681146128dd575f5ffd5b5f5f5f60608486031215614d3a575f5ffd5b83359250614d4a60208501614d12565b9150614d5860408501614c3f565b90509250925092565b5f5f60208385031215614d72575f5ffd5b82356001600160401b03811115614d87575f5ffd5b8301601f81018513614d97575f5ffd5b80356001600160401b03811115614dac575f5ffd5b8560208260061b8401011115614dc0575f5ffd5b6020919091019590945092505050565b5f5f5f60608486031215614de2575f5ffd5b83359250614d0160208501614c3f565b5f5f60408385031215614e03575f5ffd5b82359150614e1360208401614d12565b90509250929050565b5f60208284031215614e2c575f5ffd5b61267082614c3f565b5f60e08201905060018060a01b0383511682526001600160401b0360208401511660208301526001600160401b0360408401511660408301526001600160401b0360608401511660608301526080830151608083015260a0830151151560a083015260c0830151614eaa60c084018215159052565b5092915050565b60ff60f81b8816815260e060208201525f614ecf60e0830189614beb565b8281036040840152614ee18189614beb565b606084018890526001600160a01b038716608085015260a0840186905283810360c0850152845180825260208087019350909101905f5b81811015614f36578351835260209384019390920191600101614f18565b50909b9a5050505050505050505050565b5f5f60408385031215614f58575f5ffd5b614f6183614c3f565b915060208301358015158114614f75575f5ffd5b809150509250929050565b5f5f83601f840112614f90575f5ffd5b5081356001600160401b03811115614fa6575f5ffd5b602083019150836020828501011115611e16575f5ffd5b5f5f5f5f5f60808688031215614fd1575f5ffd5b614fda86614c3f565b9450614fe860208701614c3f565b93506040860135925060608601356001600160401b03811115615009575f5ffd5b61501588828901614f80565b969995985093965092949392505050565b5f5f60408385031215615037575f5ffd5b50508035926020909101359150565b5f5f60408385031215615057575f5ffd5b82359150614e1360208401614c3f565b5f5f5f5f5f5f5f60c0888a03121561507d575f5ffd5b8735965061508d60208901614d12565b955061509b60408901614c3f565b94506150a960608901614d12565b93506150b760808901614d12565b925060a08801356001600160401b038111156150d1575f5ffd5b6150dd8a828b01614f80565b989b979a50959850939692959293505050565b5f5f5f5f6101008587031215615104575f5ffd5b8435935061511460208601614d12565b9250614cbe60408601614c3f565b5f5f5f5f5f5f5f610160888a031215615139575f5ffd5b8735965061514960208901614d12565b955061515760408901614d12565b945061516560608901614c3f565b935061517360808901614d12565b925060a088013591506151898960c08a01614c7d565b905092959891949750929550565b5f5f5f5f5f60a086880312156151ab575f5ffd5b853594506151bb60208701614d12565b93506151c960408701614d12565b92506151d760608701614c3f565b91506151e560808701614d12565b90509295509295909350565b5f5f60408385031215615202575f5ffd5b61520b83614c3f565b9150614e1360208401614c3f565b5f5f5f6060848603121561522b575f5ffd5b505081359360208301359350604090920135919050565b634e487b7160e01b5f52602160045260245ffd5b602081016003831061527657634e487b7160e01b5f52602160045260245ffd5b91905290565b5f5f5f5f5f5f60c08789031215615291575f5ffd5b863595506152a160208801614d12565b94506152af60408801614c3f565b93506152bd60608801614c3f565b92506152cb60808801614d12565b91506152d960a08801614d12565b90509295509295509295565b600181811c908216806152f957607f821691505b602082108103614c8d57634e487b7160e01b5f52602260045260245ffd5b5f60208284031215615327575f5ffd5b61267082614d12565b634e487b7160e01b5f52601160045260245ffd5b81810381811115610b8457610b84615330565b602080825281018290525f8360408301825b858110156153a1576001600160a01b0361538284614c3f565b1682526020838101359083015260409283019290910190600101615369565b5095945050505050565b634e487b7160e01b5f52603260045260245ffd5b80820180821115610b8457610b84615330565b5f6001600160401b0382166001600160401b0381036153f3576153f3615330565b60010192915050565b6001600160a01b0393909316835260208301919091526001600160401b0316604082015260600190565b5f8161543457615434615330565b505f190190565b634e487b7160e01b5f52604160045260245ffd5b5f8151615460818560208601614bc9565b9290920192915050565b683d913730b6b2911d1160b91b815284515f9061548e816009850160208a01614bc9565b61202360f01b60099184019182015285516154b081600b840160208a01614bc9565b6009818301019150507f222c226465736372697074696f6e223a225365617452656c6973742061646d6960028201527f7373696f6e207469636b6574222c2261747472696275746573223a5b0000000060228201527f7b2274726169745f74797065223a224576656e74222c2276616c7565223a2200603e820152845161553e81605d840160208901614bc9565b01600281019061555690605d0162089f4b60ea1b9052565b7f7b2274726169745f74797065223a2243617465676f7279222c2276616c756522605e820152611d1160f11b607e820152615594608082018561544f565b62089f4b60ea1b8152600301979650505050505050565b5f84516155bc818460208901614bc9565b80830190507f7b2274726169745f74797065223a225469636b6574206e756d626572222c227681526630b63ab2911d1160c91b60208201528451615607816027840160208901614bc9565b62089f4b60ea1b602792909101918201527f7b2274726169745f74797065223a22537461747573222c2276616c7565223a22602a820152835161565181604a840160208801614bc9565b63227d5d7d60e01b604a9290910191820152604e0195945050505050565b7f646174613a6170706c69636174696f6e2f6a736f6e3b6261736536342c00000081525f82516156a681601d850160208701614bc9565b91909101601d0192915050565b5f602082840312156156c3575f5ffd5b5051919050565b5f602082840312156156da575f5ffd5b813560ff81168114612670575f5ffd5b634e487b7160e01b5f52601260045260245ffd5b5f63ffffffff821663ffffffff81036153f3576153f3615330565b5f6001820161572a5761572a615330565b5060010190565b8082028115828204841417610b8457610b84615330565b83815260406020820152816040820152818360608301375f818301606090810191909152601f909201601f1916010192915050565b5f825161578e818460208701614bc9565b9190910192915050565b5f826157b257634e487b7160e01b5f52601260045260245ffd5b50049056fe4142434445464748494a4b4c4d4e4f505152535455565758595a6162636465666768696a6b6c6d6e6f707172737475767778797a303132333435363738392b2fa26469706673582212200ec6ec554ac599bc446888aae170fc28c063859a94f7486793451bd56d79174764736f6c634300081c0033" as const;
