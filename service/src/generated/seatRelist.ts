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
export const seatRelistBytecode = "0x6102806040526001600455348015610015575f5ffd5b5060405161430b38038061430b833981016040819052610034916107fb565b604080518082018252600a81526914d9585d14995b1a5cdd60b21b602080830191909152825180840190935260018352603160f81b9083015290610078825f6103c8565b610120526100878160016103c8565b61014052815160208084019190912060e052815190820120610100524660a05261011360e05161010051604080517f8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f60208201529081019290925260608201524660808201523060a08201525f9060c00160405160208183030381529060405280519060200120905090565b60805250503060c052600160025582516001600160a01b03163b1580610144575060208301516001600160a01b0316155b8061015a575060408301516001600160a01b0316155b8061016457508151155b8061017c57504283608001516001600160401b031611155b806101a057508260a001516001600160401b031683608001516001600160401b0316115b806101c457508260c001516001600160401b03168360a001516001600160401b0316115b806101e957508260e001516001600160401b03168360c001516001600160401b031610155b8061020057506101008301516001600160401b0316155b1561021e5760405163c52a9bd360e01b815260040160405180910390fd5b82516001600160a01b039081166101605260208401518116610180526040840151166101a05260808301516001600160401b039081166101c05260a084015181166101e05260c084015181166102005260e084015181166102205261010084015116610240528151610260525f5b8251811015610373575f8382815181106102a8576102a8610917565b60200260200101519050805f01515f14806102cb5750602081015163ffffffff16155b156102e95760405163c52a9bd360e01b815260040160405180910390fd5b604080516060810182528251815260208084015163ffffffff16908201525f91810182905290600a9061031d85600161093f565b815260208082019290925260409081015f20835181559183015160019283018054949092015163ffffffff908116640100000000026001600160401b03199095169116179290921790915591909101905061028c565b506060830151610382906103fa565b5f5b81518110156103bf576103b78282815181106103a2576103a2610917565b602002602001015160016104ac60201b60201c565b600101610384565b50505050610b29565b5f6020835110156103e3576103dc836105cd565b90506103f4565b816103ee84826109d6565b5060ff90505b92915050565b6001600160a01b038116158061043357506001600160a01b0381165f9081526009602052604090205468010000000000000000900460ff165b156104515760405163e6c4247b60e01b815260040160405180910390fd5b6003546040516001600160a01b038084169216907f861f5103d7b54d822706d779734d89e263cbc05d639bbe49b0c3832b233cddad905f90a3600380546001600160a01b0319166001600160a01b0392909216919091179055565b6001600160a01b03821615806104cf57506003546001600160a01b038381169116145b156104ed5760405163e6c4247b60e01b815260040160405180910390fd5b6001600160a01b0382165f90815260096020526040902080548215156801000000000000000090910460ff1615150361052557505050565b805481905f9061053d906001600160401b0316610a90565b82546101009290920a6001600160401b03818102199093169183160217909155815460ff60401b198116680100000000000000008515159081029182178555604080519385169290941691909117825260208201526001600160a01b038516917fc95e7d1d65a353d2ccb83a11c0d4432d215ca43ccea7e9de743f628f29ce6654910160405180910390a2505050565b5f5f829050601f81511115610600578260405163305a27a960e01b81526004016105f79190610abb565b60405180910390fd5b805161060b82610b06565b179392505050565b634e487b7160e01b5f52604160045260245ffd5b604080519081016001600160401b038111828210171561064957610649610613565b60405290565b60405161012081016001600160401b038111828210171561064957610649610613565b604051601f8201601f191681016001600160401b038111828210171561069a5761069a610613565b604052919050565b80516001600160a01b03811681146106b8575f5ffd5b919050565b80516001600160401b03811681146106b8575f5ffd5b5f6001600160401b038211156106eb576106eb610613565b5060051b60200190565b5f82601f830112610704575f5ffd5b8151610717610712826106d3565b610672565b8082825260208201915060208360061b860101925085831115610738575f5ffd5b602085015b8381101561078f5760408188031215610754575f5ffd5b61075c610627565b81518152602082015163ffffffff81168114610776575f5ffd5b602082810191909152908452929092019160400161073d565b5095945050505050565b5f82601f8301126107a8575f5ffd5b81516107b6610712826106d3565b8082825260208201915060208360051b8601019250858311156107d7575f5ffd5b602085015b8381101561078f576107ed816106a2565b8352602092830192016107dc565b5f5f5f83850361016081121561080f575f5ffd5b61012081121561081d575f5ffd5b5061082661064f565b61082f856106a2565b815261083d602086016106a2565b602082015261084e604086016106a2565b604082015261085f606086016106a2565b6060820152610870608086016106bd565b608082015261088160a086016106bd565b60a082015261089260c086016106bd565b60c08201526108a360e086016106bd565b60e08201526108b561010086016106bd565b6101008201526101208501519093506001600160401b038111156108d7575f5ffd5b6108e3868287016106f5565b61014086015190935090506001600160401b03811115610901575f5ffd5b61090d86828701610799565b9150509250925092565b634e487b7160e01b5f52603260045260245ffd5b634e487b7160e01b5f52601160045260245ffd5b808201808211156103f4576103f461092b565b600181811c9082168061096657607f821691505b60208210810361098457634e487b7160e01b5f52602260045260245ffd5b50919050565b601f8211156109d157805f5260205f20601f840160051c810160208510156109af5750805b601f840160051c820191505b818110156109ce575f81556001016109bb565b50505b505050565b81516001600160401b038111156109ef576109ef610613565b610a03816109fd8454610952565b8461098a565b6020601f821160018114610a35575f8315610a1e5750848201515b5f19600385901b1c1916600184901b1784556109ce565b5f84815260208120601f198516915b82811015610a645787850151825560209485019460019092019101610a44565b5084821015610a8157868401515f19600387901b60f8161c191681555b50505050600190811b01905550565b5f6001600160401b0382166002600160401b03198101610ab257610ab261092b565b60010192915050565b602081525f82518060208401525f5b81811015610ae75760208186018101516040868401015201610aca565b505f604082850101526040601f19601f83011684010191505092915050565b80516020808301519190811015610984575f1960209190910360031b1b16919050565b60805160a05160c05160e05161010051610120516101405161016051610180516101a0516101c0516101e05161020051610220516102405161026051613688610c835f395f61054f01525f8181610678015261296801525f818161023d015281816114db01526115c101525f8181610576015281816114a90152611cde01525f81816104a8015281816108aa01528181610e040152818161196d01528181611eb3015281816127a8015261292c01525f8181610621015261100f01525f8181610481015281816110600152818161130001528181611d6a0152611d9201525f818161045a01528181610f99015281816118ba0152611c9f01525f81816102e201528181610aaf01528181610c5e015281816112db01528181611d480152818161259c015261269d01525f6122d101525f6122a001525f612ef401525f612ecc01525f612e2701525f612e5101525f612e7b01526136885ff3fe608060405234801561000f575f5ffd5b5060043610610234575f3560e01c806396b55f7d11610135578063dc1b00cb116100b4578063efb05a2211610079578063efb05a22146106f9578063facf880214610729578063fb6c95371461073c578063fd203e4a14610744578063feb75dcd14610757575f5ffd5b8063dc1b00cb1461069a578063e1003ac4146106ad578063e53b44d3146106c0578063e639e264146106d3578063e64ac412146106e6575f5ffd5b8063ce1888a0116100fa578063ce1888a0146105f6578063cf55928414610609578063d6207c421461061c578063d92ce14314610643578063da1a200e14610673575f5ffd5b806396b55f7d1461054a578063972863b7146105715780639a82a09a14610598578063aafb9852146105a5578063beb40ab8146105cf575f5ffd5b80635b7baf64116101c157806367c72c2d1161018657806367c72c2d146104a357806379721f96146104ca5780637dc379fa146104fc57806384b0196e1461051c578063958604fc14610537575f5ffd5b80635b7baf64146104305780635cf36634146104435780636031a52f1461044c578063612032651461045557806361d027b31461047c575f5ffd5b80634579268a116102075780634579268a1461031c57806346f372b5146103725780634d4f454b146103875780634f062c5a1461039a57806356ac0cc2146103dd575f5ffd5b806307433f301461023857806327a002e31461027c5780632936df29146102925780633013ce29146102dd575b5f5ffd5b61025f7f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160401b0390911681526020015b60405180910390f35b610284600381565b604051908152602001610273565b6102a56102a0366004612fd4565b61076a565b604051610273949392919093845260208401929092526001600160a01b031660408301526001600160401b0316606082015260800190565b6103047f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160a01b039091168152602001610273565b61032f61032a36600461300d565b6107fc565b6040805183516001600160a01b031681526020808501516001600160401b0390811691830191909152938201519093169083015215156060820152608001610273565b61038561038036600461300d565b610884565b005b610385610395366004613024565b610a52565b6103ad6103a836600461300d565b610b39565b604080518251815260208084015163ffffffff908116918301919091529282015190921690820152606001610273565b6104116103eb36600461304e565b60096020525f90815260409020546001600160401b03811690600160401b900460ff1682565b604080516001600160401b039093168352901515602083015201610273565b61038561043e36600461300d565b610b93565b61028460065481565b61028460045481565b6103047f000000000000000000000000000000000000000000000000000000000000000081565b6103047f000000000000000000000000000000000000000000000000000000000000000081565b61025f7f000000000000000000000000000000000000000000000000000000000000000081565b6104ec6104d836600461300d565b60076020525f908152604090205460ff1681565b6040519015158152602001610273565b61050f61050a36600461300d565b610cdd565b604051610273919061306e565b610524610d9c565b604051610273979695949392919061312d565b610385610545366004613024565b610dde565b6102847f000000000000000000000000000000000000000000000000000000000000000081565b61025f7f000000000000000000000000000000000000000000000000000000000000000081565b6005546104ec9060ff1681565b6102846105b33660046131c3565b600860209081525f928352604080842090915290825290205481565b6102847f8a31fb55f72b8b07923931e0fb116511a7aba49d82105a40974484b585b2ff6681565b6103856106043660046131eb565b610f8e565b610284610617366004613224565b610fe0565b61025f7f000000000000000000000000000000000000000000000000000000000000000081565b610656610651366004613244565b611379565b604080519283526001600160401b03909116602083015201610273565b61025f7f000000000000000000000000000000000000000000000000000000000000000081565b6103856106a8366004613265565b61142e565b6103856106bb366004613332565b61174b565b6103856106ce36600461304e565b6118af565b6103856106e136600461337e565b611900565b6103856106f43660046133f3565b611af7565b61070c61070736600461344d565b611b30565b604080519384526020840192909252151590820152606001610273565b610385610737366004613480565b611bf4565b610385611c68565b600354610304906001600160a01b031681565b6102846107653660046134a9565b611e00565b6005545f9081908190819060ff16156107965760405163349bd75960e21b815260040160405180910390fd5b5f5f6107a3898989611e96565b60028201545f908152600a6020526040902054825460018401549198506001600160a01b0316965091935091506107e8908a906001600160401b03168a8a888a611fe5565b955080604001519250505093509350935093565b604080516060810182525f808252602082018190529181018290529061082183612055565b505f838152600c6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b90910481169382019390935260019091015490911691810191909152915061087d8261208f565b9050915091565b60055460ff16156108a85760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642106108f1576040516334d4410d60e11b815260040160405180910390fd5b5f6108fb82612055565b80549091506001600160a01b03163314610927576040516282b42960e81b815260040160405180910390fd5b6003810154610100900460ff161561095257604051630c98289f60e41b815260040160405180910390fd5b600381015460ff161561097857604051635396457d60e11b815260040160405180910390fd5b60028101545f908152600a60205260409020600181015463ffffffff8082166401000000009092041610156109c3576040516001626862fd60e11b0319815260040160405180910390fd5b6001820180545f906109dd906001600160401b0316613526565b82546101009290920a6001600160401b0381810219909316918316021790915560038301805460ff191660019081179091558354908401546040516001600160a01b0390921692169085907f460f7ded6e1fff023ba2ae589e779f7bc4d0b0b310860c985f372f4b8e5c7242905f90a4505050565b610a5a6120c7565b60055460ff1615610a7e5760405163349bd75960e21b815260040160405180910390fd5b5f610a8a838333611e96565b5090505f5f5f610a9b8685336120ef565b91945092509050610ad76001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000163385856121c1565b826001600160a01b0316856001600160401b0316877f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f338686604051610b1f93929190613550565b60405180910390a450505050610b356001600255565b5050565b604080516060810182525f8082526020820181905291810191909152610b5e82612228565b604080516060810182528254815260019092015463ffffffff8082166020850152640100000000909104169082015292915050565b610b9b6120c7565b5f610ba582612055565b80549091506001600160a01b03163314610bd1576040516282b42960e81b815260040160405180910390fd5b60055460ff161580610bf057505f8281526007602052604090205460ff165b15610c0e57604051631546903760e21b815260040160405180910390fd5b5f828152600760209081526040808320805460ff1916600117905560028401548352600a9091528120546006805491928392610c4b90849061357a565b90915550610c8590506001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000163383612263565b336001600160a01b03168260020154847fc4a278eade19ee5ff400a2c18440a184fceff74394c2abf31f62d18a394697f184604051610cc691815260200190565b60405180910390a45050610cda6001600255565b50565b6040805160e0810182525f80825260208201819052918101829052606081018290526080810182905260a0810182905260c0810191909152610d1e82612055565b6040805160e08101825282546001600160a01b03811682526001600160401b03600160a01b90910481166020830152600184015480821693830193909352600160401b90920490911660608201526002820154608082015260039091015460ff808216151560a084015261010090910416151560c082015292915050565b5f6060805f5f5f6060610dad612299565b610db56122ca565b604080515f80825260208201909252600f60f81b9b939a50919850469750309650945092509050565b60055460ff1615610e025760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210610e4b576040516334d4410d60e11b815260040160405180910390fd5b5f610e5583612055565b80549091506001600160a01b03163314610e81576040516282b42960e81b815260040160405180910390fd5b600381015460ff161580610ea5575060018101546001600160401b03838116911614155b15610ec3576040516312c674a560e21b815260040160405180910390fd5b5f838152600c6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b90910481169382019390935260019091015490911691810191909152610f1c9061208f565b15610f3a5760405163cfd753af60e01b815260040160405180910390fd5b610f488382600201546122f7565b60038101805460ff191690556040516001600160401b0383169084907ff13b60fd3df4a0b68bdd84c1e4a2d7b9d13fe0ed67df0a38bb29c71a190ec299905f90a3505050565b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614610fd6576040516282b42960e81b815260040160405180910390fd5b610b35828261242d565b5f610fe96120c7565b60055460ff161561100d5760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642106110565760405163bf17eae760e01b815260040160405180910390fd5b6001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016330361109f5760405163e6c4247b60e01b815260040160405180910390fd5b816110bd576040516304ad577760e41b815260040160405180910390fd5b335f90815260086020908152604080832085845290915290205480156110fe576040516380c6cf0d60e01b8152600481018290526024015b60405180910390fd5b5f61110885612228565b600181015490915063ffffffff8082166401000000009092041603611140576040516352df9fe560e01b815260040160405180910390fd5b60018101805460049061116090640100000000900463ffffffff1661358d565b91906101000a81548163ffffffff021916908363ffffffff16021790555060045f815480929190611190906135a8565b909155506040805160e08101825233808252600160208084018281525f85870181815260608701828152608088018f815260a0890184815260c08a018581528c8652600b88528b86209a518b5497516001600160a01b039091166001600160e01b031990981697909717600160a01b6001600160401b0398891602178b559351978a01805493519887166fffffffffffffffffffffffffffffffff1990941693909317600160401b989096169790970294909417905591516002870155925160039095018054915161ffff1990921695151561ff001916959095176101009115159190910217909355818152600883528381208982528352838120859055898152600e835283812091815291529081208054929550916112af906135a8565b909155508054600680545f906112c69084906135c0565b90915550508054611325906001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000169033907f0000000000000000000000000000000000000000000000000000000000000000906121c1565b80546040805133815260208101929092528691859187917f93a7d8641d35721c08cfad2004d4bcefcd786e9d0fd21f541279698c39c114f7910160405180910390a450506113736001600255565b92915050565b5f828152600d602090815260408083206001600160a01b0380861685529083528184208251808401845281548082526001928301546001600160401b03908116838801908152918852600c8752858820865160608101885281549687168152600160a01b90960482169786018890529093015483169484019490945292518594911614801561140c575061140c8161208f565b15611424575080516020909101519092509050611427565b50505b9250929050565b60055460ff16156114525760405163349bd75960e21b815260040160405180910390fd5b335f908152600960209081526040918290208251808401909352546001600160401b0381168352600160401b900460ff1615159082018190526114a7576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642108061150757507f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210155b1561152557604051636d5bae9d60e11b815260040160405180910390fd5b5f61152f89612055565b6003810154909150610100900460ff161561155d57604051630c98289f60e41b815260040160405180910390fd5b80546001600160401b03898116600160a01b9092041614158061158d575080546001600160a01b03888116911614155b806115a5575081516001600160401b03878116911614155b806115b9575042856001600160401b031611155b806115f557507f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316856001600160401b0316115b1561161357604051639de9b19560e01b815260040160405180910390fd5b5f6116228a8a8a338b8b611e00565b90505f5f6116658388888080601f0160208091040260200160405190810160405280939291908181526020018383808284375f9201919091525061254992505050565b5090925090505f81600381111561167e5761167e6135d3565b14158061169d5750896001600160a01b0316826001600160a01b031614155b156116bb57604051639de9b19560e01b815260040160405180910390fd5b60038401805461ff001981166101001790915560ff16156116f25760038401805460ff1916905560028401546116f2908d906122f7565b6040516001600160401b038c16815233906001600160a01b038c16908e907fad4bf491589cb89dc790512c70285300b4da67eb0280d61c2befa670feea8a989060200160405180910390a4505050505050505050505050565b6117536120c7565b60055460ff16156117775760405163349bd75960e21b815260040160405180910390fd5b5f5f611784868686611e96565b9150915080604001516001600160401b03168360200160208101906117a991906135e7565b6001600160401b031611806117eb57506117c960408401602085016135e7565b6001600160401b03166117df60208501856135e7565b6001600160401b031610155b156118085760405162d36c8560e81b815260040160405180910390fd5b60018201546001600160401b03165f80806118248a878a6120ef565b9250925092505f6118398b868c8c8888611fe5565b9050611848898585848c612592565b836001600160a01b03168a6001600160401b03168c7f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f8c878760405161189093929190613550565b60405180910390a4505050505050506118a96001600255565b50505050565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146118f7576040516282b42960e81b815260040160405180910390fd5b610cda816126cd565b6119086120c7565b60055460ff161561192c5760405163349bd75960e21b815260040160405180910390fd5b61193c60408201602083016135e7565b6001600160401b031661195260208301836135e7565b6001600160401b03161015806119a857506001600160401b037f00000000000000000000000000000000000000000000000000000000000000001661199d60408301602084016135e7565b6001600160401b0316115b156119c55760405162d36c8560e81b815260040160405180910390fd5b5f6119d3888888888861277a565b5f898152600b6020526040812060028101549293509181906119f6908988611b30565b92505091508015611a1a57604051637355262760e11b815260040160405180910390fd5b5f5f5f611a288e878d6120ef565b925092509250611a3b8b8484888c612592565b826001600160a01b0316876001600160401b03168f7f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f8e8686604051611a8393929190613550565b60405180910390a488876001600160401b03168f7f37138513b4db3095ea5cc05560a4443926f3a93243d7741c7ddedf32f515baac8e604051611ad591906001600160a01b0391909116815260200190565b60405180910390a450505050505050611aee6001600255565b50505050505050565b60055460ff1615611b1b5760405163349bd75960e21b815260040160405180910390fd5b611b28858585858561277a565b505050505050565b5f5f5f611b3c86612228565b545f878152600e602090815260408083206001600160a01b03999099168084529882528083205481517f143b69d7c255b13e7016d3eb763547cc7359a68150de47f13dc1a58bc4fe472c818501524681840152306060820152608081019b909b5260a08b019990995260c08a0184905260e08a0198909852610100808a01979097528751808a0390970187526101209098018752855195880195909520808652600f90975294909320549495939460ff169392505050565b5f5f611c01853386611b30565b92505091508282141580611c125750805b15611c1e575050505050565b5f828152600f6020526040808220805460ff19166001179055518491339188917fa1a5efd76c1326e947eea4774c8c4103366844d61f25687683564b5c1cdb47bb91a45050505050565b611c706120c7565b60055460ff1615611c945760405163349bd75960e21b815260040160405180910390fd5b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614611cdc576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210611d255760405163e732788160e01b815260040160405180910390fd5b6005805460ff191660011790556006548015611d9057611d906001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000167f000000000000000000000000000000000000000000000000000000000000000030846121c1565b7f00000000000000000000000000000000000000000000000000000000000000006001600160a01b03167fe5cc25d76d9d49a22aead69155bab2aa1a014ef127061c945168d9b46036cb2582604051611deb91815260200190565b60405180910390a250611dfe6001600255565b565b604080517f8a31fb55f72b8b07923931e0fb116511a7aba49d82105a40974484b585b2ff6660208201529081018790526001600160401b0380871660608301526001600160a01b038087166080840152851660a083015280841660c0830152821660e08201525f90611e8b906101000160405160208183030381529060405280519060200120612c12565b979650505050505050565b604080516060810182525f808252602082018190529181018290527f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210611efa576040516334d4410d60e11b815260040160405180910390fd5b611f0385612055565b5f868152600c6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091526003820154919350915060ff161580611f825750836001600160401b031681602001516001600160401b031614155b80611f935750611f918161208f565b155b15611fb1576040516305c934c360e01b815260040160405180910390fd5b80516001600160a01b03848116911614611fdd576040516282b42960e81b815260040160405180910390fd5b935093915050565b6040805146602080830191909152308284015260608201989098526001600160401b0396871660808201529490951660a08501526001600160a01b0392831660c0850152911660e08301526101008083019190915282518083039091018152610120909101909152805191012090565b5f818152600b6020526040902080546001600160a01b031661208a576040516319a1b6d960e21b815260040160405180910390fd5b919050565b6005545f9060ff161580156120ad575081516001600160a01b031615155b8015611373575050604001516001600160401b0316421090565b60028054036120e957604051633ee5aeb560e01b815260040160405180910390fd5b60028055565b815460028301545f818152600a60205260408120546001600160a01b03909316929161211c9087906122f7565b84546001600160a01b0319166001600160a01b038516908117865560028601545f908152600e602090815260408083209383529290529081208054909190612163906135a8565b9091555060038501805460ff191690558454859060149061219390600160a01b90046001600160401b0316613526565b91906101000a8154816001600160401b0302191690836001600160401b031602179055905093509350939050565b6040516001600160a01b0384811660248301528381166044830152606482018390526118a99186918216906323b872dd906084015b604051602081830303815290604052915060e01b6020820180516001600160e01b038381831617835250505050612c3e565b5f818152600a602052604081206001810154909163ffffffff909116900361208a5760405163e142361760e01b815260040160405180910390fd5b6040516001600160a01b0383811660248301526044820183905261229491859182169063a9059cbb906064016121f6565b505050565b60606122c57f00000000000000000000000000000000000000000000000000000000000000005f612caa565b905090565b60606122c57f00000000000000000000000000000000000000000000000000000000000000006001612caa565b5f828152600c6020908152604091829020825160608101845281546001600160a01b0381168083526001600160401b03600160a01b9092048216948301949094526001909201549091169281019290925261235157505050565b5f828152600d6020908152604080832084516001600160a01b03168452825291829020825180840190935280548084526001909101546001600160401b031691830191909152841480156123be575081602001516001600160401b031681602001516001600160401b0316145b156123fb575f838152600d6020908152604080832085516001600160a01b031684529091528120908155600101805467ffffffffffffffff191690555b5050505f908152600c6020526040902080546001600160e01b0319168155600101805467ffffffffffffffff19169055565b6001600160a01b038216158061245057506003546001600160a01b038381169116145b1561246e5760405163e6c4247b60e01b815260040160405180910390fd5b6001600160a01b0382165f9081526009602052604090208054821515600160401b90910460ff161515036124a157505050565b805481905f906124b9906001600160401b0316613526565b82546101009290920a6001600160401b03818102199093169183160217909155815468ff0000000000000000198116600160401b8515159081029182178555604080519385169290941691909117825260208201526001600160a01b038516917fc95e7d1d65a353d2ccb83a11c0d4432d215ca43ccea7e9de743f628f29ce6654910160405180910390a2505050565b5f5f5f8351604103612580576020840151604085015160608601515f1a61257288828585612d53565b95509550955050505061258b565b505081515f91506002905b9250925092565b6001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001663ef55bec68630866125d160208701876135e7565b6125e160408801602089016135e7565b886125f260608a0160408b01613600565b6040516001600160e01b031960e08a901b1681526001600160a01b03978816600482015296909516602487015260448601939093526001600160401b03918216606486015216608484015260a483015260ff1660c4820152606084013560e48201526080840135610104820152610124015f604051808303815f87803b15801561267a575f5ffd5b505af115801561268c573d5f5f3e3d5ffd5b506126c69250506001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001690508585612263565b5050505050565b6001600160a01b038116158061270157506001600160a01b0381165f90815260096020526040902054600160401b900460ff165b1561271f5760405163e6c4247b60e01b815260040160405180910390fd5b6003546040516001600160a01b038084169216907f861f5103d7b54d822706d779734d89e263cbc05d639bbe49b0c3832b233cddad905f90a3600380546001600160a01b0319166001600160a01b0392909216919091179055565b6003545f906001600160a01b031633146127a6576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642106127ef576040516334d4410d60e11b815260040160405180910390fd5b5f6127f987612055565b600381015490915060ff161580612820575060018101546001600160401b03878116911614155b80612842575060018101546001600160401b03868116600160401b9092041614155b15612860576040516312c674a560e21b815260040160405180910390fd5b5f878152600c6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091526128b99061208f565b156128d75760405163cfd753af60e01b815260040160405180910390fd5b6001600160a01b03841615806128f9575080546001600160a01b038581169116145b156129175760405163e6c4247b60e01b815260040160405180910390fd5b42836001600160401b031611158061296057507f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316836001600160401b0316115b806129a757507f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642846001600160401b03166129a5919061357a565b115b156129c45760405162d36c8560e81b815260040160405180910390fd5b5f6129d3826002015486611379565b50905080156129f857604051636f1c5a3760e01b8152600481018290526024016110f5565b612a068883600201546122f7565b600182018054600890612a2890600160401b90046001600160401b0316613526565b91906101000a8154816001600160401b0302191690836001600160401b03160217905592506040518060600160405280866001600160a01b03168152602001846001600160401b03168152602001856001600160401b0316815250600c5f8a81526020019081526020015f205f820151815f015f6101000a8154816001600160a01b0302191690836001600160a01b031602179055506020820151815f0160146101000a8154816001600160401b0302191690836001600160401b031602179055506040820151816001015f6101000a8154816001600160401b0302191690836001600160401b031602179055509050506040518060400160405280898152602001846001600160401b0316815250600d5f846002015481526020019081526020015f205f876001600160a01b03166001600160a01b031681526020019081526020015f205f820151815f01556020820151816001015f6101000a8154816001600160401b0302191690836001600160401b03160217905550905050846001600160a01b0316876001600160401b0316897f1fce56e407456b8a2f80eee9209b80b94da1ba65965954a0094bc7bba351d32a8688604051612bff9291906001600160401b0392831681529116602082015260400190565b60405180910390a4505095945050505050565b5f611373612c1e612e1b565b8360405161190160f01b8152600281019290925260228201526042902090565b5f5f60205f8451602086015f885af180612c5d576040513d5f823e3d81fd5b50505f513d91508115612c74578060011415612c81565b6001600160a01b0384163b155b156118a957604051635274afe760e01b81526001600160a01b03851660048201526024016110f5565b606060ff8314612cc457612cbd83612f44565b9050611373565b818054612cd090613620565b80601f0160208091040260200160405190810160405280929190818152602001828054612cfc90613620565b8015612d475780601f10612d1e57610100808354040283529160200191612d47565b820191905f5260205f20905b815481529060010190602001808311612d2a57829003601f168201915b50505050509050611373565b5f80807f7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0841115612d8c57505f91506003905082612e11565b604080515f808252602082018084528a905260ff891692820192909252606081018790526080810186905260019060a0016020604051602081039080840390855afa158015612ddd573d5f5f3e3d5ffd5b5050604051601f1901519150506001600160a01b038116612e0857505f925060019150829050612e11565b92505f91508190505b9450945094915050565b5f306001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016148015612e7357507f000000000000000000000000000000000000000000000000000000000000000046145b15612e9d57507f000000000000000000000000000000000000000000000000000000000000000090565b6122c5604080517f8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f60208201527f0000000000000000000000000000000000000000000000000000000000000000918101919091527f000000000000000000000000000000000000000000000000000000000000000060608201524660808201523060a08201525f9060c00160405160208183030381529060405280519060200120905090565b60605f612f5083612f81565b6040805160208082528183019092529192505f91906020820181803683375050509182525060208101929092525090565b5f60ff8216601f81111561137357604051632cd44ac360e21b815260040160405180910390fd5b80356001600160401b038116811461208a575f5ffd5b80356001600160a01b038116811461208a575f5ffd5b5f5f5f60608486031215612fe6575f5ffd5b83359250612ff660208501612fa8565b915061300460408501612fbe565b90509250925092565b5f6020828403121561301d575f5ffd5b5035919050565b5f5f60408385031215613035575f5ffd5b8235915061304560208401612fa8565b90509250929050565b5f6020828403121561305e575f5ffd5b61306782612fbe565b9392505050565b5f60e08201905060018060a01b0383511682526001600160401b0360208401511660208301526001600160401b0360408401511660408301526001600160401b0360608401511660608301526080830151608083015260a0830151151560a083015260c08301516130e360c084018215159052565b5092915050565b5f81518084525f5b8181101561310e576020818501810151868301820152016130f2565b505f602082860101526020601f19601f83011685010191505092915050565b60ff60f81b8816815260e060208201525f61314b60e08301896130ea565b828103604084015261315d81896130ea565b606084018890526001600160a01b038716608085015260a0840186905283810360c0850152845180825260208087019350909101905f5b818110156131b2578351835260209384019390920191600101613194565b50909b9a5050505050505050505050565b5f5f604083850312156131d4575f5ffd5b6131dd83612fbe565b946020939093013593505050565b5f5f604083850312156131fc575f5ffd5b61320583612fbe565b915060208301358015158114613219575f5ffd5b809150509250929050565b5f5f60408385031215613235575f5ffd5b50508035926020909101359150565b5f5f60408385031215613255575f5ffd5b8235915061304560208401612fbe565b5f5f5f5f5f5f5f60c0888a03121561327b575f5ffd5b8735965061328b60208901612fa8565b955061329960408901612fbe565b94506132a760608901612fa8565b93506132b560808901612fa8565b925060a08801356001600160401b038111156132cf575f5ffd5b8801601f81018a136132df575f5ffd5b80356001600160401b038111156132f4575f5ffd5b8a6020828401011115613305575f5ffd5b602082019350809250505092959891949750929550565b5f60a0828403121561332c575f5ffd5b50919050565b5f5f5f5f6101008587031215613346575f5ffd5b8435935061335660208601612fa8565b925061336460408601612fbe565b9150613373866060870161331c565b905092959194509250565b5f5f5f5f5f5f5f610160888a031215613395575f5ffd5b873596506133a560208901612fa8565b95506133b360408901612fa8565b94506133c160608901612fbe565b93506133cf60808901612fa8565b925060a088013591506133e58960c08a0161331c565b905092959891949750929550565b5f5f5f5f5f60a08688031215613407575f5ffd5b8535945061341760208701612fa8565b935061342560408701612fa8565b925061343360608701612fbe565b915061344160808701612fa8565b90509295509295909350565b5f5f5f6060848603121561345f575f5ffd5b8335925061346f60208501612fbe565b929592945050506040919091013590565b5f5f5f60608486031215613492575f5ffd5b505081359360208301359350604090920135919050565b5f5f5f5f5f5f60c087890312156134be575f5ffd5b863595506134ce60208801612fa8565b94506134dc60408801612fbe565b93506134ea60608801612fbe565b92506134f860808801612fa8565b915061350660a08801612fa8565b90509295509295509295565b634e487b7160e01b5f52601160045260245ffd5b5f6001600160401b0382166001600160401b03810361354757613547613512565b60010192915050565b6001600160a01b0393909316835260208301919091526001600160401b0316604082015260600190565b8181038181111561137357611373613512565b5f63ffffffff821663ffffffff810361354757613547613512565b5f600182016135b9576135b9613512565b5060010190565b8082018082111561137357611373613512565b634e487b7160e01b5f52602160045260245ffd5b5f602082840312156135f7575f5ffd5b61306782612fa8565b5f60208284031215613610575f5ffd5b813560ff81168114613067575f5ffd5b600181811c9082168061363457607f821691505b60208210810361332c57634e487b7160e01b5f52602260045260245ffdfea2646970667358221220ceefe111f10d10d618c9f8365949557ece10e33cbe49d5056466a566ccb6719064736f6c634300081c0033" as const;
