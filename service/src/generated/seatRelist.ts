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
    "outputs": [],
    "stateMutability": "nonpayable"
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
    "name": "EIP712DomainChanged",
    "inputs": [],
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
    "name": "TierStillAvailable",
    "inputs": []
  },
  {
    "type": "error",
    "name": "Unauthorized",
    "inputs": []
  }
] as const;
export const seatRelistBytecode = "0x6102806040526001600455348015610015575f5ffd5b506040516146dd3803806146dd833981016040819052610034916107fb565b604080518082018252600a81526914d9585d14995b1a5cdd60b21b602080830191909152825180840190935260018352603160f81b9083015290610078825f6103c8565b610120526100878160016103c8565b61014052815160208084019190912060e052815190820120610100524660a05261011360e05161010051604080517f8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f60208201529081019290925260608201524660808201523060a08201525f9060c00160405160208183030381529060405280519060200120905090565b60805250503060c052600160025582516001600160a01b03163b1580610144575060208301516001600160a01b0316155b8061015a575060408301516001600160a01b0316155b8061016457508151155b8061017c57504283608001516001600160401b031611155b806101a057508260a001516001600160401b031683608001516001600160401b0316115b806101c457508260c001516001600160401b03168360a001516001600160401b0316115b806101e957508260e001516001600160401b03168360c001516001600160401b031610155b8061020057506101008301516001600160401b0316155b1561021e5760405163c52a9bd360e01b815260040160405180910390fd5b82516001600160a01b039081166101605260208401518116610180526040840151166101a05260808301516001600160401b039081166101c05260a084015181166101e05260c084015181166102005260e084015181166102205261010084015116610240528151610260525f5b8251811015610373575f8382815181106102a8576102a8610917565b60200260200101519050805f01515f14806102cb5750602081015163ffffffff16155b156102e95760405163c52a9bd360e01b815260040160405180910390fd5b604080516060810182528251815260208084015163ffffffff16908201525f91810182905290600b9061031d85600161093f565b815260208082019290925260409081015f20835181559183015160019283018054949092015163ffffffff908116640100000000026001600160401b03199095169116179290921790915591909101905061028c565b506060830151610382906103fa565b5f5b81518110156103bf576103b78282815181106103a2576103a2610917565b602002602001015160016104ac60201b60201c565b600101610384565b50505050610b29565b5f6020835110156103e3576103dc836105cd565b90506103f4565b816103ee84826109d6565b5060ff90505b92915050565b6001600160a01b038116158061043357506001600160a01b0381165f9081526009602052604090205468010000000000000000900460ff165b156104515760405163e6c4247b60e01b815260040160405180910390fd5b6003546040516001600160a01b038084169216907f861f5103d7b54d822706d779734d89e263cbc05d639bbe49b0c3832b233cddad905f90a3600380546001600160a01b0319166001600160a01b0392909216919091179055565b6001600160a01b03821615806104cf57506003546001600160a01b038381169116145b156104ed5760405163e6c4247b60e01b815260040160405180910390fd5b6001600160a01b0382165f90815260096020526040902080548215156801000000000000000090910460ff1615150361052557505050565b805481905f9061053d906001600160401b0316610a90565b82546101009290920a6001600160401b03818102199093169183160217909155815460ff60401b198116680100000000000000008515159081029182178555604080519385169290941691909117825260208201526001600160a01b038516917fc95e7d1d65a353d2ccb83a11c0d4432d215ca43ccea7e9de743f628f29ce6654910160405180910390a2505050565b5f5f829050601f81511115610600578260405163305a27a960e01b81526004016105f79190610abb565b60405180910390fd5b805161060b82610b06565b179392505050565b634e487b7160e01b5f52604160045260245ffd5b604080519081016001600160401b038111828210171561064957610649610613565b60405290565b60405161012081016001600160401b038111828210171561064957610649610613565b604051601f8201601f191681016001600160401b038111828210171561069a5761069a610613565b604052919050565b80516001600160a01b03811681146106b8575f5ffd5b919050565b80516001600160401b03811681146106b8575f5ffd5b5f6001600160401b038211156106eb576106eb610613565b5060051b60200190565b5f82601f830112610704575f5ffd5b8151610717610712826106d3565b610672565b8082825260208201915060208360061b860101925085831115610738575f5ffd5b602085015b8381101561078f5760408188031215610754575f5ffd5b61075c610627565b81518152602082015163ffffffff81168114610776575f5ffd5b602082810191909152908452929092019160400161073d565b5095945050505050565b5f82601f8301126107a8575f5ffd5b81516107b6610712826106d3565b8082825260208201915060208360051b8601019250858311156107d7575f5ffd5b602085015b8381101561078f576107ed816106a2565b8352602092830192016107dc565b5f5f5f83850361016081121561080f575f5ffd5b61012081121561081d575f5ffd5b5061082661064f565b61082f856106a2565b815261083d602086016106a2565b602082015261084e604086016106a2565b604082015261085f606086016106a2565b6060820152610870608086016106bd565b608082015261088160a086016106bd565b60a082015261089260c086016106bd565b60c08201526108a360e086016106bd565b60e08201526108b561010086016106bd565b6101008201526101208501519093506001600160401b038111156108d7575f5ffd5b6108e3868287016106f5565b61014086015190935090506001600160401b03811115610901575f5ffd5b61090d86828701610799565b9150509250925092565b634e487b7160e01b5f52603260045260245ffd5b634e487b7160e01b5f52601160045260245ffd5b808201808211156103f4576103f461092b565b600181811c9082168061096657607f821691505b60208210810361098457634e487b7160e01b5f52602260045260245ffd5b50919050565b601f8211156109d157805f5260205f20601f840160051c810160208510156109af5750805b601f840160051c820191505b818110156109ce575f81556001016109bb565b50505b505050565b81516001600160401b038111156109ef576109ef610613565b610a03816109fd8454610952565b8461098a565b6020601f821160018114610a35575f8315610a1e5750848201515b5f19600385901b1c1916600184901b1784556109ce565b5f84815260208120601f198516915b82811015610a645787850151825560209485019460019092019101610a44565b5084821015610a8157868401515f19600387901b60f8161c191681555b50505050600190811b01905550565b5f6001600160401b0382166002600160401b03198101610ab257610ab261092b565b60010192915050565b602081525f82518060208401525f5b81811015610ae75760208186018101516040868401015201610aca565b505f604082850101526040601f19601f83011684010191505092915050565b80516020808301519190811015610984575f1960209190910360031b1b16919050565b60805160a05160c05160e05161010051610120516101405161016051610180516101a0516101c0516101e05161020051610220516102405161026051613a45610c985f395f6105a501525f81816106d60152612c4e01525f818161025e0152818161160601526116ec01525f81816105cc015281816115d40152611e0301525f818161050e01528181610b75015281816110cf01528181611a9201528181611fd801528181612a8e0152612c1201525f818161067f015281816108c801526112da01525f81816104e7015281816109fd0152818161132b0152818161142e01528181611e8f0152611eb701525f81816104c00152818161088901528181611264015281816119df0152611dc401525f818161030301528181610d7a01528181610f290152818161140301528181611e6d01528181612882015261298301525f6125b701525f61258601525f6131da01525f6131b201525f61310d01525f61313701525f6131610152613a455ff3fe608060405234801561000f575f5ffd5b5060043610610255575f3560e01c806396b55f7d11610140578063da1a200e116100bf578063e64ac41211610084578063e64ac41214610744578063efb05a2214610757578063facf880214610787578063fb6c95371461079a578063fd203e4a146107a2578063feb75dcd146107b5575f5ffd5b8063da1a200e146106d1578063dc1b00cb146106f8578063e1003ac41461070b578063e53b44d31461071e578063e639e26414610731575f5ffd5b8063beb40ab811610105578063beb40ab81461062d578063ce1888a014610654578063cf55928414610667578063d6207c421461067a578063d92ce143146106a1575f5ffd5b806396b55f7d146105a0578063972863b7146105c75780639a82a09a146105ee578063a3fc0beb146105fb578063aafb985214610603575f5ffd5b806356ac0cc2116101d757806361d027b31161019c57806361d027b3146104e257806367c72c2d1461050957806379721f96146105305780637dc379fa1461055257806384b0196e14610572578063958604fc1461058d575f5ffd5b806356ac0cc2146104435780635b7baf64146104965780635cf36634146104a95780636031a52f146104b257806361203265146104bb575f5ffd5b8063421a46ae1161021d578063421a46ae146103525780634579268a1461038457806346f372b5146103da5780634d4f454b146103ed5780634f062c5a14610400575f5ffd5b806307433f301461025957806327a002e31461029d5780632936df29146102b35780633013ce29146102fe57806341058e2b1461033d575b5f5ffd5b6102807f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160401b0390911681526020015b60405180910390f35b6102a5600481565b604051908152602001610294565b6102c66102c13660046132ba565b6107c8565b604051610294949392919093845260208401929092526001600160a01b031660408301526001600160401b0316606082015260800190565b6103257f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160a01b039091168152602001610294565b61035061034b3660046132f3565b61085a565b005b610374610360366004613362565b600a6020525f908152604090205460ff1681565b6040519015158152602001610294565b610397610392366004613362565b610ac7565b6040805183516001600160a01b031681526020808501516001600160401b0390811691830191909152938201519093169083015215156060820152608001610294565b6103506103e8366004613362565b610b4f565b6103506103fb366004613379565b610d1d565b61041361040e366004613362565b610e04565b604080518251815260208084015163ffffffff908116918301919091529282015190921690820152606001610294565b6104776104513660046133a3565b60096020525f90815260409020546001600160401b03811690600160401b900460ff1682565b604080516001600160401b039093168352901515602083015201610294565b6103506104a4366004613362565b610e5e565b6102a560065481565b6102a560045481565b6103257f000000000000000000000000000000000000000000000000000000000000000081565b6103257f000000000000000000000000000000000000000000000000000000000000000081565b6102807f000000000000000000000000000000000000000000000000000000000000000081565b61037461053e366004613362565b60076020525f908152604090205460ff1681565b610565610560366004613362565b610fa8565b60405161029491906133c3565b61057a611067565b6040516102949796959493929190613482565b61035061059b366004613379565b6110a9565b6102a57f000000000000000000000000000000000000000000000000000000000000000081565b6102807f000000000000000000000000000000000000000000000000000000000000000081565b6005546103749060ff1681565b6102a5603281565b6102a5610611366004613518565b600860209081525f928352604080842090915290825290205481565b6102a57f8a31fb55f72b8b07923931e0fb116511a7aba49d82105a40974484b585b2ff6681565b610350610662366004613540565b611259565b6102a5610675366004613579565b6112ab565b6102807f000000000000000000000000000000000000000000000000000000000000000081565b6106b46106af366004613599565b6114a4565b604080519283526001600160401b03909116602083015201610294565b6102807f000000000000000000000000000000000000000000000000000000000000000081565b6103506107063660046135ba565b611559565b610350610719366004613687565b611876565b61035061072c3660046133a3565b6119d4565b61035061073f3660046136d3565b611a25565b610350610752366004613748565b611c1c565b61076a6107653660046137a2565b611c55565b604080519384526020840192909252151590820152606001610294565b6103506107953660046137d5565b611d19565b610350611d8d565b600354610325906001600160a01b031681565b6102a56107c33660046137fe565b611f25565b6005545f9081908190819060ff16156107f45760405163349bd75960e21b815260040160405180910390fd5b5f5f610801898989611fbb565b60028201545f908152600b6020526040902054825460018401549198506001600160a01b031696509193509150610846908a906001600160401b03168a8a888a61210a565b955080604001519250505093509350935093565b60055460ff161561087e5760405163349bd75960e21b815260040160405180910390fd5b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146108c6576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316421061090f5760405163bf17eae760e01b815260040160405180910390fd5b80158061091c5750603281115b1561093a576040516324ddcad760e01b815260040160405180910390fd5b5f828260405160200161094e929190613867565b60408051601f1981840301815291815281516020928301205f818152600a90935291205490915060ff161561099657604051636517d83f60e01b815260040160405180910390fd5b5f818152600a60205260408120805460ff191660011790555b82811015610ac157368484838181106109ca576109ca6138bb565b6040029190910191505f90506109e360208301836133a3565b6001600160a01b03161480610a3557506001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016610a2a60208301836133a3565b6001600160a01b0316145b15610a535760405163e6c4247b60e01b815260040160405180910390fd5b5f610a6d60208301803590610a6890856133a3565b61217a565b9050610a7c60208301836133a3565b6001600160a01b03168260200135827f5994ae4ccb110fc8ee24a0c788da1817a78c51bab7480a644bbaf10035ce804f60405160405180910390a450506001016109af565b50505050565b604080516060810182525f8082526020820181905291810182905290610aec8361233b565b505f838152600d6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091529150610b4882612375565b9050915091565b60055460ff1615610b735760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210610bbc576040516334d4410d60e11b815260040160405180910390fd5b5f610bc68261233b565b80549091506001600160a01b03163314610bf2576040516282b42960e81b815260040160405180910390fd5b6003810154610100900460ff1615610c1d57604051630c98289f60e41b815260040160405180910390fd5b600381015460ff1615610c4357604051635396457d60e11b815260040160405180910390fd5b60028101545f908152600b60205260409020600181015463ffffffff808216640100000000909204161015610c8e576040516001626862fd60e11b0319815260040160405180910390fd5b6001820180545f90610ca8906001600160401b03166138e3565b82546101009290920a6001600160401b0381810219909316918316021790915560038301805460ff191660019081179091558354908401546040516001600160a01b0390921692169085907f460f7ded6e1fff023ba2ae589e779f7bc4d0b0b310860c985f372f4b8e5c7242905f90a4505050565b610d256123ad565b60055460ff1615610d495760405163349bd75960e21b815260040160405180910390fd5b5f610d55838333611fbb565b5090505f5f5f610d668685336123d5565b91945092509050610da26001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000163385856124a7565b826001600160a01b0316856001600160401b0316877f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f338686604051610dea9392919061390d565b60405180910390a450505050610e006001600255565b5050565b604080516060810182525f8082526020820181905291810191909152610e298261250e565b604080516060810182528254815260019092015463ffffffff8082166020850152640100000000909104169082015292915050565b610e666123ad565b5f610e708261233b565b80549091506001600160a01b03163314610e9c576040516282b42960e81b815260040160405180910390fd5b60055460ff161580610ebb57505f8281526007602052604090205460ff165b15610ed957604051631546903760e21b815260040160405180910390fd5b5f828152600760209081526040808320805460ff1916600117905560028401548352600b9091528120546006805491928392610f16908490613937565b90915550610f5090506001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000163383612549565b336001600160a01b03168260020154847fc4a278eade19ee5ff400a2c18440a184fceff74394c2abf31f62d18a394697f184604051610f9191815260200190565b60405180910390a45050610fa56001600255565b50565b6040805160e0810182525f80825260208201819052918101829052606081018290526080810182905260a0810182905260c0810191909152610fe98261233b565b6040805160e08101825282546001600160a01b03811682526001600160401b03600160a01b90910481166020830152600184015480821693830193909352600160401b90920490911660608201526002820154608082015260039091015460ff808216151560a084015261010090910416151560c082015292915050565b5f6060805f5f5f606061107861257f565b6110806125b0565b604080515f80825260208201909252600f60f81b9b939a50919850469750309650945092509050565b60055460ff16156110cd5760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210611116576040516334d4410d60e11b815260040160405180910390fd5b5f6111208361233b565b80549091506001600160a01b0316331461114c576040516282b42960e81b815260040160405180910390fd5b600381015460ff161580611170575060018101546001600160401b03838116911614155b1561118e576040516312c674a560e21b815260040160405180910390fd5b5f838152600d6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091526111e790612375565b156112055760405163cfd753af60e01b815260040160405180910390fd5b6112138382600201546125dd565b60038101805460ff191690556040516001600160401b0383169084907ff13b60fd3df4a0b68bdd84c1e4a2d7b9d13fe0ed67df0a38bb29c71a190ec299905f90a3505050565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146112a1576040516282b42960e81b815260040160405180910390fd5b610e008282612713565b5f6112b46123ad565b60055460ff16156112d85760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642106113215760405163bf17eae760e01b815260040160405180910390fd5b6001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016330361136a5760405163e6c4247b60e01b815260040160405180910390fd5b81611388576040516304ad577760e41b815260040160405180910390fd5b335f90815260086020908152604080832085845290915290205480156113c9576040516380c6cf0d60e01b8152600481018290526024015b60405180910390fd5b6113d3843361217a565b335f8181526008602090815260408083208884528252808320859055888352600b909152902054919350611453907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316907f0000000000000000000000000000000000000000000000000000000000000000846124a7565b60408051338152602081018390528691859187917f93a7d8641d35721c08cfad2004d4bcefcd786e9d0fd21f541279698c39c114f7910160405180910390a4505061149e6001600255565b92915050565b5f828152600e602090815260408083206001600160a01b0380861685529083528184208251808401845281548082526001928301546001600160401b03908116838801908152918852600d8752858820865160608101885281549687168152600160a01b909604821697860188905290930154831694840194909452925185949116148015611537575061153781612375565b1561154f575080516020909101519092509050611552565b50505b9250929050565b60055460ff161561157d5760405163349bd75960e21b815260040160405180910390fd5b335f908152600960209081526040918290208251808401909352546001600160401b0381168352600160401b900460ff1615159082018190526115d2576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642108061163257507f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210155b1561165057604051636d5bae9d60e11b815260040160405180910390fd5b5f61165a8961233b565b6003810154909150610100900460ff161561168857604051630c98289f60e41b815260040160405180910390fd5b80546001600160401b03898116600160a01b909204161415806116b8575080546001600160a01b03888116911614155b806116d0575081516001600160401b03878116911614155b806116e4575042856001600160401b031611155b8061172057507f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316856001600160401b0316115b1561173e57604051639de9b19560e01b815260040160405180910390fd5b5f61174d8a8a8a338b8b611f25565b90505f5f6117908388888080601f0160208091040260200160405190810160405280939291908181526020018383808284375f9201919091525061282f92505050565b5090925090505f8160038111156117a9576117a961394a565b1415806117c85750896001600160a01b0316826001600160a01b031614155b156117e657604051639de9b19560e01b815260040160405180910390fd5b60038401805461ff001981166101001790915560ff161561181d5760038401805460ff19169055600284015461181d908d906125dd565b6040516001600160401b038c16815233906001600160a01b038c16908e907fad4bf491589cb89dc790512c70285300b4da67eb0280d61c2befa670feea8a989060200160405180910390a4505050505050505050505050565b61187e6123ad565b60055460ff16156118a25760405163349bd75960e21b815260040160405180910390fd5b5f5f6118af868686611fbb565b9150915080604001516001600160401b03168360200160208101906118d4919061395e565b6001600160401b0316118061191657506118f4604084016020850161395e565b6001600160401b031661190a602085018561395e565b6001600160401b031610155b156119335760405162d36c8560e81b815260040160405180910390fd5b60018201546001600160401b03165f808061194f8a878a6123d5565b9250925092505f6119648b868c8c888861210a565b9050611973898585848c612878565b836001600160a01b03168a6001600160401b03168c7f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f8c87876040516119bb9392919061390d565b60405180910390a450505050505050610ac16001600255565b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614611a1c576040516282b42960e81b815260040160405180910390fd5b610fa5816129b3565b611a2d6123ad565b60055460ff1615611a515760405163349bd75960e21b815260040160405180910390fd5b611a61604082016020830161395e565b6001600160401b0316611a77602083018361395e565b6001600160401b0316101580611acd57506001600160401b037f000000000000000000000000000000000000000000000000000000000000000016611ac2604083016020840161395e565b6001600160401b0316115b15611aea5760405162d36c8560e81b815260040160405180910390fd5b5f611af88888888888612a60565b5f898152600c602052604081206002810154929350918190611b1b908988611c55565b92505091508015611b3f57604051637355262760e11b815260040160405180910390fd5b5f5f5f611b4d8e878d6123d5565b925092509250611b608b8484888c612878565b826001600160a01b0316876001600160401b03168f7f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f8e8686604051611ba89392919061390d565b60405180910390a488876001600160401b03168f7f37138513b4db3095ea5cc05560a4443926f3a93243d7741c7ddedf32f515baac8e604051611bfa91906001600160a01b0391909116815260200190565b60405180910390a450505050505050611c136001600255565b50505050505050565b60055460ff1615611c405760405163349bd75960e21b815260040160405180910390fd5b611c4d8585858585612a60565b505050505050565b5f5f5f611c618661250e565b545f878152600f602090815260408083206001600160a01b03999099168084529882528083205481517f143b69d7c255b13e7016d3eb763547cc7359a68150de47f13dc1a58bc4fe472c818501524681840152306060820152608081019b909b5260a08b019990995260c08a0184905260e08a0198909852610100808a01979097528751808a0390970187526101209098018752855195880195909520808652601090975294909320549495939460ff169392505050565b5f5f611d26853386611c55565b92505091508282141580611d375750805b15611d43575050505050565b5f82815260106020526040808220805460ff19166001179055518491339188917fa1a5efd76c1326e947eea4774c8c4103366844d61f25687683564b5c1cdb47bb91a45050505050565b611d956123ad565b60055460ff1615611db95760405163349bd75960e21b815260040160405180910390fd5b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614611e01576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210611e4a5760405163e732788160e01b815260040160405180910390fd5b6005805460ff191660011790556006548015611eb557611eb56001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000167f000000000000000000000000000000000000000000000000000000000000000030846124a7565b7f00000000000000000000000000000000000000000000000000000000000000006001600160a01b03167fe5cc25d76d9d49a22aead69155bab2aa1a014ef127061c945168d9b46036cb2582604051611f1091815260200190565b60405180910390a250611f236001600255565b565b604080517f8a31fb55f72b8b07923931e0fb116511a7aba49d82105a40974484b585b2ff6660208201529081018790526001600160401b0380871660608301526001600160a01b038087166080840152851660a083015280841660c0830152821660e08201525f90611fb0906101000160405160208183030381529060405280519060200120612ef8565b979650505050505050565b604080516060810182525f808252602082018190529181018290527f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316421061201f576040516334d4410d60e11b815260040160405180910390fd5b6120288561233b565b5f868152600d6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091526003820154919350915060ff1615806120a75750836001600160401b031681602001516001600160401b031614155b806120b857506120b681612375565b155b156120d6576040516305c934c360e01b815260040160405180910390fd5b80516001600160a01b03848116911614612102576040516282b42960e81b815260040160405180910390fd5b935093915050565b6040805146602080830191909152308284015260608201989098526001600160401b0396871660808201529490951660a08501526001600160a01b0392831660c0850152911660e08301526101008083019190915282518083039091018152610120909101909152805191012090565b5f5f6121858461250e565b600181015490915063ffffffff80821664010000000090920416036121bd576040516352df9fe560e01b815260040160405180910390fd5b6001810180546004906121dd90640100000000900463ffffffff16613977565b91906101000a81548163ffffffff021916908363ffffffff16021790555060045f81548092919061220d90613992565b909155506040805160e0810182526001600160a01b03808716808352600160208085018281525f86880181815260608801828152608089018f815260a08a0184815260c08b018581528d8652600c88528c86209b518c5497516001600160401b03908116600160a01b026001600160e01b031990991691909c1617969096178b559251968a01805492518a16600160401b026fffffffffffffffffffffffffffffffff1990931697909916969096171790965592516002870155935160039095018054945115156101000261ff00199615159690961661ffff199095169490941794909417909255888252600f835283822090825290915290812080549294509161231790613992565b909155508054600680545f9061232e9084906139aa565b9091555091949350505050565b5f818152600c6020526040902080546001600160a01b0316612370576040516319a1b6d960e21b815260040160405180910390fd5b919050565b6005545f9060ff16158015612393575081516001600160a01b031615155b801561149e575050604001516001600160401b0316421090565b60028054036123cf57604051633ee5aeb560e01b815260040160405180910390fd5b60028055565b815460028301545f818152600b60205260408120546001600160a01b0390931692916124029087906125dd565b84546001600160a01b0319166001600160a01b038516908117865560028601545f908152600f60209081526040808320938352929052908120805490919061244990613992565b9091555060038501805460ff191690558454859060149061247990600160a01b90046001600160401b03166138e3565b91906101000a8154816001600160401b0302191690836001600160401b031602179055905093509350939050565b6040516001600160a01b038481166024830152838116604483015260648201839052610ac19186918216906323b872dd906084015b604051602081830303815290604052915060e01b6020820180516001600160e01b038381831617835250505050612f24565b5f818152600b602052604081206001810154909163ffffffff90911690036123705760405163e142361760e01b815260040160405180910390fd5b6040516001600160a01b0383811660248301526044820183905261257a91859182169063a9059cbb906064016124dc565b505050565b60606125ab7f00000000000000000000000000000000000000000000000000000000000000005f612f90565b905090565b60606125ab7f00000000000000000000000000000000000000000000000000000000000000006001612f90565b5f828152600d6020908152604091829020825160608101845281546001600160a01b0381168083526001600160401b03600160a01b9092048216948301949094526001909201549091169281019290925261263757505050565b5f828152600e6020908152604080832084516001600160a01b03168452825291829020825180840190935280548084526001909101546001600160401b031691830191909152841480156126a4575081602001516001600160401b031681602001516001600160401b0316145b156126e1575f838152600e6020908152604080832085516001600160a01b031684529091528120908155600101805467ffffffffffffffff191690555b5050505f908152600d6020526040902080546001600160e01b0319168155600101805467ffffffffffffffff19169055565b6001600160a01b038216158061273657506003546001600160a01b038381169116145b156127545760405163e6c4247b60e01b815260040160405180910390fd5b6001600160a01b0382165f9081526009602052604090208054821515600160401b90910460ff1615150361278757505050565b805481905f9061279f906001600160401b03166138e3565b82546101009290920a6001600160401b03818102199093169183160217909155815468ff0000000000000000198116600160401b8515159081029182178555604080519385169290941691909117825260208201526001600160a01b038516917fc95e7d1d65a353d2ccb83a11c0d4432d215ca43ccea7e9de743f628f29ce6654910160405180910390a2505050565b5f5f5f8351604103612866576020840151604085015160608601515f1a61285888828585613039565b955095509550505050612871565b505081515f91506002905b9250925092565b6001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001663ef55bec68630866128b7602087018761395e565b6128c7604088016020890161395e565b886128d860608a0160408b016139bd565b6040516001600160e01b031960e08a901b1681526001600160a01b03978816600482015296909516602487015260448601939093526001600160401b03918216606486015216608484015260a483015260ff1660c4820152606084013560e48201526080840135610104820152610124015f604051808303815f87803b158015612960575f5ffd5b505af1158015612972573d5f5f3e3d5ffd5b506129ac9250506001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001690508585612549565b5050505050565b6001600160a01b03811615806129e757506001600160a01b0381165f90815260096020526040902054600160401b900460ff165b15612a055760405163e6c4247b60e01b815260040160405180910390fd5b6003546040516001600160a01b038084169216907f861f5103d7b54d822706d779734d89e263cbc05d639bbe49b0c3832b233cddad905f90a3600380546001600160a01b0319166001600160a01b0392909216919091179055565b6003545f906001600160a01b03163314612a8c576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210612ad5576040516334d4410d60e11b815260040160405180910390fd5b5f612adf8761233b565b600381015490915060ff161580612b06575060018101546001600160401b03878116911614155b80612b28575060018101546001600160401b03868116600160401b9092041614155b15612b46576040516312c674a560e21b815260040160405180910390fd5b5f878152600d6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b90910481169382019390935260019091015490911691810191909152612b9f90612375565b15612bbd5760405163cfd753af60e01b815260040160405180910390fd5b6001600160a01b0384161580612bdf575080546001600160a01b038581169116145b15612bfd5760405163e6c4247b60e01b815260040160405180910390fd5b42836001600160401b0316111580612c4657507f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316836001600160401b0316115b80612c8d57507f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642846001600160401b0316612c8b9190613937565b115b15612caa5760405162d36c8560e81b815260040160405180910390fd5b5f612cb98260020154866114a4565b5090508015612cde57604051636f1c5a3760e01b8152600481018290526024016113c0565b612cec8883600201546125dd565b600182018054600890612d0e90600160401b90046001600160401b03166138e3565b91906101000a8154816001600160401b0302191690836001600160401b03160217905592506040518060600160405280866001600160a01b03168152602001846001600160401b03168152602001856001600160401b0316815250600d5f8a81526020019081526020015f205f820151815f015f6101000a8154816001600160a01b0302191690836001600160a01b031602179055506020820151815f0160146101000a8154816001600160401b0302191690836001600160401b031602179055506040820151816001015f6101000a8154816001600160401b0302191690836001600160401b031602179055509050506040518060400160405280898152602001846001600160401b0316815250600e5f846002015481526020019081526020015f205f876001600160a01b03166001600160a01b031681526020019081526020015f205f820151815f01556020820151816001015f6101000a8154816001600160401b0302191690836001600160401b03160217905550905050846001600160a01b0316876001600160401b0316897f1fce56e407456b8a2f80eee9209b80b94da1ba65965954a0094bc7bba351d32a8688604051612ee59291906001600160401b0392831681529116602082015260400190565b60405180910390a4505095945050505050565b5f61149e612f04613101565b8360405161190160f01b8152600281019290925260228201526042902090565b5f5f60205f8451602086015f885af180612f43576040513d5f823e3d81fd5b50505f513d91508115612f5a578060011415612f67565b6001600160a01b0384163b155b15610ac157604051635274afe760e01b81526001600160a01b03851660048201526024016113c0565b606060ff8314612faa57612fa38361322a565b905061149e565b818054612fb6906139dd565b80601f0160208091040260200160405190810160405280929190818152602001828054612fe2906139dd565b801561302d5780601f106130045761010080835404028352916020019161302d565b820191905f5260205f20905b81548152906001019060200180831161301057829003601f168201915b5050505050905061149e565b5f80807f7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a084111561307257505f915060039050826130f7565b604080515f808252602082018084528a905260ff891692820192909252606081018790526080810186905260019060a0016020604051602081039080840390855afa1580156130c3573d5f5f3e3d5ffd5b5050604051601f1901519150506001600160a01b0381166130ee57505f9250600191508290506130f7565b92505f91508190505b9450945094915050565b5f306001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614801561315957507f000000000000000000000000000000000000000000000000000000000000000046145b1561318357507f000000000000000000000000000000000000000000000000000000000000000090565b6125ab604080517f8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f60208201527f0000000000000000000000000000000000000000000000000000000000000000918101919091527f000000000000000000000000000000000000000000000000000000000000000060608201524660808201523060a08201525f9060c00160405160208183030381529060405280519060200120905090565b60605f61323683613267565b6040805160208082528183019092529192505f91906020820181803683375050509182525060208101929092525090565b5f60ff8216601f81111561149e57604051632cd44ac360e21b815260040160405180910390fd5b80356001600160401b0381168114612370575f5ffd5b80356001600160a01b0381168114612370575f5ffd5b5f5f5f606084860312156132cc575f5ffd5b833592506132dc6020850161328e565b91506132ea604085016132a4565b90509250925092565b5f5f60208385031215613304575f5ffd5b82356001600160401b03811115613319575f5ffd5b8301601f81018513613329575f5ffd5b80356001600160401b0381111561333e575f5ffd5b8560208260061b8401011115613352575f5ffd5b6020919091019590945092505050565b5f60208284031215613372575f5ffd5b5035919050565b5f5f6040838503121561338a575f5ffd5b8235915061339a6020840161328e565b90509250929050565b5f602082840312156133b3575f5ffd5b6133bc826132a4565b9392505050565b5f60e08201905060018060a01b0383511682526001600160401b0360208401511660208301526001600160401b0360408401511660408301526001600160401b0360608401511660608301526080830151608083015260a0830151151560a083015260c083015161343860c084018215159052565b5092915050565b5f81518084525f5b8181101561346357602081850181015186830182015201613447565b505f602082860101526020601f19601f83011685010191505092915050565b60ff60f81b8816815260e060208201525f6134a060e083018961343f565b82810360408401526134b2818961343f565b606084018890526001600160a01b038716608085015260a0840186905283810360c0850152845180825260208087019350909101905f5b818110156135075783518352602093840193909201916001016134e9565b50909b9a5050505050505050505050565b5f5f60408385031215613529575f5ffd5b613532836132a4565b946020939093013593505050565b5f5f60408385031215613551575f5ffd5b61355a836132a4565b91506020830135801515811461356e575f5ffd5b809150509250929050565b5f5f6040838503121561358a575f5ffd5b50508035926020909101359150565b5f5f604083850312156135aa575f5ffd5b8235915061339a602084016132a4565b5f5f5f5f5f5f5f60c0888a0312156135d0575f5ffd5b873596506135e06020890161328e565b95506135ee604089016132a4565b94506135fc6060890161328e565b935061360a6080890161328e565b925060a08801356001600160401b03811115613624575f5ffd5b8801601f81018a13613634575f5ffd5b80356001600160401b03811115613649575f5ffd5b8a602082840101111561365a575f5ffd5b602082019350809250505092959891949750929550565b5f60a08284031215613681575f5ffd5b50919050565b5f5f5f5f610100858703121561369b575f5ffd5b843593506136ab6020860161328e565b92506136b9604086016132a4565b91506136c88660608701613671565b905092959194509250565b5f5f5f5f5f5f5f610160888a0312156136ea575f5ffd5b873596506136fa6020890161328e565b95506137086040890161328e565b9450613716606089016132a4565b93506137246080890161328e565b925060a0880135915061373a8960c08a01613671565b905092959891949750929550565b5f5f5f5f5f60a0868803121561375c575f5ffd5b8535945061376c6020870161328e565b935061377a6040870161328e565b9250613788606087016132a4565b91506137966080870161328e565b90509295509295909350565b5f5f5f606084860312156137b4575f5ffd5b833592506137c4602085016132a4565b929592945050506040919091013590565b5f5f5f606084860312156137e7575f5ffd5b505081359360208301359350604090920135919050565b5f5f5f5f5f5f60c08789031215613813575f5ffd5b863595506138236020880161328e565b9450613831604088016132a4565b935061383f606088016132a4565b925061384d6080880161328e565b915061385b60a0880161328e565b90509295509295509295565b602080825281018290525f8360408301825b858110156138b1576001600160a01b03613892846132a4565b1682526020838101359083015260409283019290910190600101613879565b5095945050505050565b634e487b7160e01b5f52603260045260245ffd5b634e487b7160e01b5f52601160045260245ffd5b5f6001600160401b0382166001600160401b038103613904576139046138cf565b60010192915050565b6001600160a01b0393909316835260208301919091526001600160401b0316604082015260600190565b8181038181111561149e5761149e6138cf565b634e487b7160e01b5f52602160045260245ffd5b5f6020828403121561396e575f5ffd5b6133bc8261328e565b5f63ffffffff821663ffffffff8103613904576139046138cf565b5f600182016139a3576139a36138cf565b5060010190565b8082018082111561149e5761149e6138cf565b5f602082840312156139cd575f5ffd5b813560ff811681146133bc575f5ffd5b600181811c908216806139f157607f821691505b60208210810361368157634e487b7160e01b5f52602260045260245ffdfea2646970667358221220cfcf503dac377c65265056463f7ec3c55c4a43c8e87c4798efcf0fd871d0f72264736f6c634300081c0033" as const;
