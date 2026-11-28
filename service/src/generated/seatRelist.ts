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
export const seatRelistBytecode = "0x6102806040526001600455348015610015575f5ffd5b50604051613e09380380613e09833981016040819052610034916107fb565b604080518082018252600a81526914d9585d14995b1a5cdd60b21b602080830191909152825180840190935260018352603160f81b9083015290610078825f6103c8565b610120526100878160016103c8565b61014052815160208084019190912060e052815190820120610100524660a05261011360e05161010051604080517f8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f60208201529081019290925260608201524660808201523060a08201525f9060c00160405160208183030381529060405280519060200120905090565b60805250503060c052600160025582516001600160a01b03163b1580610144575060208301516001600160a01b0316155b8061015a575060408301516001600160a01b0316155b8061016457508151155b8061017c57504283608001516001600160401b031611155b806101a057508260a001516001600160401b031683608001516001600160401b0316115b806101c457508260c001516001600160401b03168360a001516001600160401b0316115b806101e957508260e001516001600160401b03168360c001516001600160401b031610155b8061020057506101008301516001600160401b0316155b1561021e5760405163c52a9bd360e01b815260040160405180910390fd5b82516001600160a01b039081166101605260208401518116610180526040840151166101a05260808301516001600160401b039081166101c05260a084015181166101e05260c084015181166102005260e084015181166102205261010084015116610240528151610260525f5b8251811015610373575f8382815181106102a8576102a8610917565b60200260200101519050805f01515f14806102cb5750602081015163ffffffff16155b156102e95760405163c52a9bd360e01b815260040160405180910390fd5b604080516060810182528251815260208084015163ffffffff16908201525f91810182905290600a9061031d85600161093f565b815260208082019290925260409081015f20835181559183015160019283018054949092015163ffffffff908116640100000000026001600160401b03199095169116179290921790915591909101905061028c565b506060830151610382906103fa565b5f5b81518110156103bf576103b78282815181106103a2576103a2610917565b602002602001015160016104ac60201b60201c565b600101610384565b50505050610b29565b5f6020835110156103e3576103dc836105cd565b90506103f4565b816103ee84826109d6565b5060ff90505b92915050565b6001600160a01b038116158061043357506001600160a01b0381165f9081526009602052604090205468010000000000000000900460ff165b156104515760405163e6c4247b60e01b815260040160405180910390fd5b6003546040516001600160a01b038084169216907f861f5103d7b54d822706d779734d89e263cbc05d639bbe49b0c3832b233cddad905f90a3600380546001600160a01b0319166001600160a01b0392909216919091179055565b6001600160a01b03821615806104cf57506003546001600160a01b038381169116145b156104ed5760405163e6c4247b60e01b815260040160405180910390fd5b6001600160a01b0382165f90815260096020526040902080548215156801000000000000000090910460ff1615150361052557505050565b805481905f9061053d906001600160401b0316610a90565b82546101009290920a6001600160401b03818102199093169183160217909155815460ff60401b198116680100000000000000008515159081029182178555604080519385169290941691909117825260208201526001600160a01b038516917fc95e7d1d65a353d2ccb83a11c0d4432d215ca43ccea7e9de743f628f29ce6654910160405180910390a2505050565b5f5f829050601f81511115610600578260405163305a27a960e01b81526004016105f79190610abb565b60405180910390fd5b805161060b82610b06565b179392505050565b634e487b7160e01b5f52604160045260245ffd5b604080519081016001600160401b038111828210171561064957610649610613565b60405290565b60405161012081016001600160401b038111828210171561064957610649610613565b604051601f8201601f191681016001600160401b038111828210171561069a5761069a610613565b604052919050565b80516001600160a01b03811681146106b8575f5ffd5b919050565b80516001600160401b03811681146106b8575f5ffd5b5f6001600160401b038211156106eb576106eb610613565b5060051b60200190565b5f82601f830112610704575f5ffd5b8151610717610712826106d3565b610672565b8082825260208201915060208360061b860101925085831115610738575f5ffd5b602085015b8381101561078f5760408188031215610754575f5ffd5b61075c610627565b81518152602082015163ffffffff81168114610776575f5ffd5b602082810191909152908452929092019160400161073d565b5095945050505050565b5f82601f8301126107a8575f5ffd5b81516107b6610712826106d3565b8082825260208201915060208360051b8601019250858311156107d7575f5ffd5b602085015b8381101561078f576107ed816106a2565b8352602092830192016107dc565b5f5f5f83850361016081121561080f575f5ffd5b61012081121561081d575f5ffd5b5061082661064f565b61082f856106a2565b815261083d602086016106a2565b602082015261084e604086016106a2565b604082015261085f606086016106a2565b6060820152610870608086016106bd565b608082015261088160a086016106bd565b60a082015261089260c086016106bd565b60c08201526108a360e086016106bd565b60e08201526108b561010086016106bd565b6101008201526101208501519093506001600160401b038111156108d7575f5ffd5b6108e3868287016106f5565b61014086015190935090506001600160401b03811115610901575f5ffd5b61090d86828701610799565b9150509250925092565b634e487b7160e01b5f52603260045260245ffd5b634e487b7160e01b5f52601160045260245ffd5b808201808211156103f4576103f461092b565b600181811c9082168061096657607f821691505b60208210810361098457634e487b7160e01b5f52602260045260245ffd5b50919050565b601f8211156109d157805f5260205f20601f840160051c810160208510156109af5750805b601f840160051c820191505b818110156109ce575f81556001016109bb565b50505b505050565b81516001600160401b038111156109ef576109ef610613565b610a03816109fd8454610952565b8461098a565b6020601f821160018114610a35575f8315610a1e5750848201515b5f19600385901b1c1916600184901b1784556109ce565b5f84815260208120601f198516915b82811015610a645787850151825560209485019460019092019101610a44565b5084821015610a8157868401515f19600387901b60f8161c191681555b50505050600190811b01905550565b5f6001600160401b0382166002600160401b03198101610ab257610ab261092b565b60010192915050565b602081525f82518060208401525f5b81811015610ae75760208186018101516040868401015201610aca565b505f604082850101526040601f19601f83011684010191505092915050565b80516020808301519190811015610984575f1960209190910360031b1b16919050565b60805160a05160c05160e05161010051610120516101405161016051610180516101a0516101c0516101e0516102005161022051610240516102605161318d610c7c5f395f61052e01525f81816106570152611a9001525f818161021c0152818161144f015261153501525f81816105550152818161141d0152611db101525f81816104870152818161083301528181610d96015281816118d001528181611a540152611f8601525f81816106000152610fa101525f818161046001528181610ff20152818161127401528181611e3d0152611e6501525f818161043901528181610f2b0152818161183a0152611d7201525f81816102c101528181610a3801528181610bf00152818161124f01528181611e1b0152818161263c015261273d01525f61237101525f61234001525f612afc01525f612ad401525f612a2f01525f612a5901525f612a83015261318d5ff3fe608060405234801561000f575f5ffd5b5060043610610213575f3560e01c8063958604fc1161011f578063d92ce143116100a9578063e53b44d311610079578063e53b44d31461069f578063e64ac412146106b2578063fb6c9537146106c5578063fd203e4a146106cd578063feb75dcd146106e0575f5ffd5b8063d92ce14314610622578063da1a200e14610652578063dc1b00cb14610679578063e1003ac41461068c575f5ffd5b8063aafb9852116100ef578063aafb985214610584578063beb40ab8146105ae578063ce1888a0146105d5578063cf559284146105e8578063d6207c42146105fb575f5ffd5b8063958604fc1461051657806396b55f7d14610529578063972863b7146105505780639a82a09a14610577575f5ffd5b80635b7baf64116101a057806361d027b31161017057806361d027b31461045b57806367c72c2d1461048257806379721f96146104a95780637dc379fa146104db57806384b0196e146104fb575f5ffd5b80635b7baf641461040f5780635cf36634146104225780636031a52f1461042b5780636120326514610434575f5ffd5b80634579268a116101e65780634579268a146102fb57806346f372b5146103515780634d4f454b146103665780634f062c5a1461037957806356ac0cc2146103bc575f5ffd5b806307433f301461021757806327a002e31461025b5780632936df29146102715780633013ce29146102bc575b5f5ffd5b61023e7f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160401b0390911681526020015b60405180910390f35b610263600281565b604051908152602001610252565b61028461027f366004612bdc565b6106f3565b604051610252949392919093845260208401929092526001600160a01b031660408301526001600160401b0316606082015260800190565b6102e37f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160a01b039091168152602001610252565b61030e610309366004612c15565b610785565b6040805183516001600160a01b031681526020808501516001600160401b0390811691830191909152938201519093169083015215156060820152608001610252565b61036461035f366004612c15565b61080d565b005b610364610374366004612c2c565b6109db565b61038c610387366004612c15565b610acb565b604080518251815260208084015163ffffffff908116918301919091529282015190921690820152606001610252565b6103f06103ca366004612c56565b60096020525f90815260409020546001600160401b03811690600160401b900460ff1682565b604080516001600160401b039093168352901515602083015201610252565b61036461041d366004612c15565b610b25565b61026360065481565b61026360045481565b6102e37f000000000000000000000000000000000000000000000000000000000000000081565b6102e37f000000000000000000000000000000000000000000000000000000000000000081565b61023e7f000000000000000000000000000000000000000000000000000000000000000081565b6104cb6104b7366004612c15565b60076020525f908152604090205460ff1681565b6040519015158152602001610252565b6104ee6104e9366004612c15565b610c6f565b6040516102529190612c76565b610503610d2e565b6040516102529796959493929190612d35565b610364610524366004612c2c565b610d70565b6102637f000000000000000000000000000000000000000000000000000000000000000081565b61023e7f000000000000000000000000000000000000000000000000000000000000000081565b6005546104cb9060ff1681565b610263610592366004612dcb565b600860209081525f928352604080842090915290825290205481565b6102637f8a31fb55f72b8b07923931e0fb116511a7aba49d82105a40974484b585b2ff6681565b6103646105e3366004612df3565b610f20565b6102636105f6366004612e2c565b610f72565b61023e7f000000000000000000000000000000000000000000000000000000000000000081565b610635610630366004612e4c565b6112ed565b604080519283526001600160401b03909116602083015201610252565b61023e7f000000000000000000000000000000000000000000000000000000000000000081565b610364610687366004612e6d565b6113a2565b61036461069a366004612f24565b6116bf565b6103646106ad366004612c56565b61182f565b6103646106c0366004612f78565b611880565b610364611d3b565b6003546102e3906001600160a01b031681565b6102636106ee366004612fd2565b611ed3565b6005545f9081908190819060ff161561071f5760405163349bd75960e21b815260040160405180910390fd5b5f5f61072c898989611f69565b60028201545f908152600a6020526040902054825460018401549198506001600160a01b031696509193509150610771908a906001600160401b03168a8a888a6120b8565b955080604001519250505093509350935093565b604080516060810182525f80825260208201819052918101829052906107aa83612128565b505f838152600c6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b90910481169382019390935260019091015490911691810191909152915061080682612162565b9050915091565b60055460ff16156108315760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316421061087a576040516334d4410d60e11b815260040160405180910390fd5b5f61088482612128565b80549091506001600160a01b031633146108b0576040516282b42960e81b815260040160405180910390fd5b6003810154610100900460ff16156108db57604051630c98289f60e41b815260040160405180910390fd5b600381015460ff161561090157604051635396457d60e11b815260040160405180910390fd5b60028101545f908152600a60205260409020600181015463ffffffff80821664010000000090920416101561094c576040516001626862fd60e11b0319815260040160405180910390fd5b6001820180545f90610966906001600160401b031661304f565b82546101009290920a6001600160401b0381810219909316918316021790915560038301805460ff191660019081179091558354908401546040516001600160a01b0390921692169085907f460f7ded6e1fff023ba2ae589e779f7bc4d0b0b310860c985f372f4b8e5c7242905f90a4505050565b6109e361219a565b60055460ff1615610a075760405163349bd75960e21b815260040160405180910390fd5b5f610a13838333611f69565b5090505f5f5f610a248685336121c2565b91945092509050610a606001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016338585612261565b60408051338152602081018490526001600160401b038381168284015291516001600160a01b0386169288169189917f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f9181900360600190a450505050610ac76001600255565b5050565b604080516060810182525f8082526020820181905291810191909152610af0826122c8565b604080516060810182528254815260019092015463ffffffff8082166020850152640100000000909104169082015292915050565b610b2d61219a565b5f610b3782612128565b80549091506001600160a01b03163314610b63576040516282b42960e81b815260040160405180910390fd5b60055460ff161580610b8257505f8281526007602052604090205460ff165b15610ba057604051631546903760e21b815260040160405180910390fd5b5f828152600760209081526040808320805460ff1916600117905560028401548352600a9091528120546006805491928392610bdd908490613079565b90915550610c1790506001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000163383612303565b336001600160a01b03168260020154847fc4a278eade19ee5ff400a2c18440a184fceff74394c2abf31f62d18a394697f184604051610c5891815260200190565b60405180910390a45050610c6c6001600255565b50565b6040805160e0810182525f80825260208201819052918101829052606081018290526080810182905260a0810182905260c0810191909152610cb082612128565b6040805160e08101825282546001600160a01b03811682526001600160401b03600160a01b90910481166020830152600184015480821693830193909352600160401b90920490911660608201526002820154608082015260039091015460ff808216151560a084015261010090910416151560c082015292915050565b5f6060805f5f5f6060610d3f612339565b610d4761236a565b604080515f80825260208201909252600f60f81b9b939a50919850469750309650945092509050565b60055460ff1615610d945760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210610ddd576040516334d4410d60e11b815260040160405180910390fd5b5f610de783612128565b80549091506001600160a01b03163314610e13576040516282b42960e81b815260040160405180910390fd5b600381015460ff161580610e37575060018101546001600160401b03838116911614155b15610e55576040516312c674a560e21b815260040160405180910390fd5b5f838152600c6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b90910481169382019390935260019091015490911691810191909152610eae90612162565b15610ecc5760405163cfd753af60e01b815260040160405180910390fd5b610eda838260020154612397565b60038101805460ff191690556040516001600160401b0383169084907ff13b60fd3df4a0b68bdd84c1e4a2d7b9d13fe0ed67df0a38bb29c71a190ec299905f90a3505050565b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614610f68576040516282b42960e81b815260040160405180910390fd5b610ac782826124cd565b5f610f7b61219a565b60055460ff1615610f9f5760405163349bd75960e21b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210610fe85760405163bf17eae760e01b815260040160405180910390fd5b6001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001633036110315760405163e6c4247b60e01b815260040160405180910390fd5b8161104f576040516304ad577760e41b815260040160405180910390fd5b335f9081526008602090815260408083208584529091529020548015611090576040516380c6cf0d60e01b8152600481018290526024015b60405180910390fd5b5f61109a856122c8565b600181015490915063ffffffff80821664010000000090920416036110d2576040516352df9fe560e01b815260040160405180910390fd5b6001810180546004906110f290640100000000900463ffffffff1661308c565b91906101000a81548163ffffffff021916908363ffffffff16021790555060045f815480929190611122906130a7565b909155506040805160e08101825233808252600160208084018281525f85870181815260608701828152608088018f815260a0890184815260c08a018581528c8652600b88528b86209a518b5497516001600160a01b039091166001600160e01b031990981697909717600160a01b6001600160401b0398891602178b559351978a01805493519887166fffffffffffffffffffffffffffffffff1990941693909317600160401b989096169790970294909417905591516002870155925160039095018054915161ffff1990921695151561ff00191695909517610100911515919091021790935590815260088252828120888252909152908120829055825460068054939650909290919061123a9084906130bf565b90915550508054611299906001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000169033907f000000000000000000000000000000000000000000000000000000000000000090612261565b80546040805133815260208101929092528691859187917f93a7d8641d35721c08cfad2004d4bcefcd786e9d0fd21f541279698c39c114f7910160405180910390a450506112e76001600255565b92915050565b5f828152600d602090815260408083206001600160a01b0380861685529083528184208251808401845281548082526001928301546001600160401b03908116838801908152918852600c8752858820865160608101885281549687168152600160a01b909604821697860188905290930154831694840194909452925185949116148015611380575061138081612162565b1561139857508051602090910151909250905061139b565b50505b9250929050565b60055460ff16156113c65760405163349bd75960e21b815260040160405180910390fd5b335f908152600960209081526040918290208251808401909352546001600160401b0381168352600160401b900460ff16151590820181905261141b576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642108061147b57507f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210155b1561149957604051636d5bae9d60e11b815260040160405180910390fd5b5f6114a389612128565b6003810154909150610100900460ff16156114d157604051630c98289f60e41b815260040160405180910390fd5b80546001600160401b03898116600160a01b90920416141580611501575080546001600160a01b03888116911614155b80611519575081516001600160401b03878116911614155b8061152d575042856001600160401b031611155b8061156957507f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316856001600160401b0316115b1561158757604051639de9b19560e01b815260040160405180910390fd5b5f6115968a8a8a338b8b611ed3565b90505f5f6115d98388888080601f0160208091040260200160405190810160405280939291908181526020018383808284375f920191909152506125e992505050565b5090925090505f8160038111156115f2576115f26130d2565b1415806116115750896001600160a01b0316826001600160a01b031614155b1561162f57604051639de9b19560e01b815260040160405180910390fd5b60038401805461ff001981166101001790915560ff16156116665760038401805460ff191690556002840154611666908d90612397565b6040516001600160401b038c16815233906001600160a01b038c16908e907fad4bf491589cb89dc790512c70285300b4da67eb0280d61c2befa670feea8a989060200160405180910390a4505050505050505050505050565b6116c761219a565b60055460ff16156116eb5760405163349bd75960e21b815260040160405180910390fd5b5f5f6116f8868686611f69565b9150915080604001516001600160401b031683602001602081019061171d91906130e6565b6001600160401b0316118061175f575061173d60408401602085016130e6565b6001600160401b031661175360208501856130e6565b6001600160401b031610155b1561177c5760405162d36c8560e81b815260040160405180910390fd5b60018201546001600160401b03165f80806117988a878a6121c2565b9250925092505f6117ad8b868c8c88886120b8565b90506117bc898585848c612632565b604080516001600160a01b038b81168252602082018690526001600160401b03858116838501529251908716928d16918e917f8a7d030f8421a98405050b728a923afa38270a28575d8dd6149bdea5a9c1ef2f9181900360600190a4505050505050506118296001600255565b50505050565b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614611877576040516282b42960e81b815260040160405180910390fd5b610c6c8161276d565b60055460ff16156118a45760405163349bd75960e21b815260040160405180910390fd5b6003546001600160a01b031633146118ce576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210611917576040516334d4410d60e11b815260040160405180910390fd5b5f61192186612128565b600381015490915060ff161580611948575060018101546001600160401b03868116911614155b8061196a575060018101546001600160401b03858116600160401b9092041614155b15611988576040516312c674a560e21b815260040160405180910390fd5b5f868152600c6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091526119e190612162565b156119ff5760405163cfd753af60e01b815260040160405180910390fd5b6001600160a01b0383161580611a21575080546001600160a01b038481169116145b15611a3f5760405163e6c4247b60e01b815260040160405180910390fd5b42826001600160401b0316111580611a8857507f00000000000000000000000000000000000000000000000000000000000000006001600160401b0316826001600160401b0316115b80611acf57507f00000000000000000000000000000000000000000000000000000000000000006001600160401b031642836001600160401b0316611acd9190613079565b115b15611aec5760405162d36c8560e81b815260040160405180910390fd5b5f611afb8260020154856112ed565b5090508015611b2057604051636f1c5a3760e01b815260048101829052602401611087565b611b2e878360020154612397565b5f82600101600881819054906101000a90046001600160401b0316611b529061304f565b91906101000a8154816001600160401b0302191690836001600160401b03160217905590506040518060600160405280866001600160a01b03168152602001826001600160401b03168152602001856001600160401b0316815250600c5f8a81526020019081526020015f205f820151815f015f6101000a8154816001600160a01b0302191690836001600160a01b031602179055506020820151815f0160146101000a8154816001600160401b0302191690836001600160401b031602179055506040820151816001015f6101000a8154816001600160401b0302191690836001600160401b031602179055509050506040518060400160405280898152602001826001600160401b0316815250600d5f856002015481526020019081526020015f205f876001600160a01b03166001600160a01b031681526020019081526020015f205f820151815f01556020820151816001015f6101000a8154816001600160401b0302191690836001600160401b03160217905550905050846001600160a01b0316876001600160401b0316897f1fce56e407456b8a2f80eee9209b80b94da1ba65965954a0094bc7bba351d32a8488604051611d299291906001600160401b0392831681529116602082015260400190565b60405180910390a45050505050505050565b611d4361219a565b60055460ff1615611d675760405163349bd75960e21b815260040160405180910390fd5b336001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001614611daf576040516282b42960e81b815260040160405180910390fd5b7f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210611df85760405163e732788160e01b815260040160405180910390fd5b6005805460ff191660011790556006548015611e6357611e636001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000167f00000000000000000000000000000000000000000000000000000000000000003084612261565b7f00000000000000000000000000000000000000000000000000000000000000006001600160a01b03167fe5cc25d76d9d49a22aead69155bab2aa1a014ef127061c945168d9b46036cb2582604051611ebe91815260200190565b60405180910390a250611ed16001600255565b565b604080517f8a31fb55f72b8b07923931e0fb116511a7aba49d82105a40974484b585b2ff6660208201529081018790526001600160401b0380871660608301526001600160a01b038087166080840152851660a083015280841660c0830152821660e08201525f90611f5e90610100016040516020818303038152906040528051906020012061281a565b979650505050505050565b604080516060810182525f808252602082018190529181018290527f00000000000000000000000000000000000000000000000000000000000000006001600160401b03164210611fcd576040516334d4410d60e11b815260040160405180910390fd5b611fd685612128565b5f868152600c6020908152604091829020825160608101845281546001600160a01b03811682526001600160401b03600160a01b909104811693820193909352600190910154909116918101919091526003820154919350915060ff1615806120555750836001600160401b031681602001516001600160401b031614155b80612066575061206481612162565b155b15612084576040516305c934c360e01b815260040160405180910390fd5b80516001600160a01b038481169116146120b0576040516282b42960e81b815260040160405180910390fd5b935093915050565b6040805146602080830191909152308284015260608201989098526001600160401b0396871660808201529490951660a08501526001600160a01b0392831660c0850152911660e08301526101008083019190915282518083039091018152610120909101909152805191012090565b5f818152600b6020526040902080546001600160a01b031661215d576040516319a1b6d960e21b815260040160405180910390fd5b919050565b6005545f9060ff16158015612180575081516001600160a01b031615155b80156112e7575050604001516001600160401b0316421090565b60028054036121bc57604051633ee5aeb560e01b815260040160405180910390fd5b60028055565b815460028301545f818152600a60205260408120546001600160a01b0390931692916121ef908790612397565b84546001600160a01b0319166001600160a01b0385161780865560038601805460ff19169055859060149061223390600160a01b90046001600160401b031661304f565b91906101000a8154816001600160401b0302191690836001600160401b031602179055905093509350939050565b6040516001600160a01b0384811660248301528381166044830152606482018390526118299186918216906323b872dd906084015b604051602081830303815290604052915060e01b6020820180516001600160e01b038381831617835250505050612846565b5f818152600a602052604081206001810154909163ffffffff909116900361215d5760405163e142361760e01b815260040160405180910390fd5b6040516001600160a01b0383811660248301526044820183905261233491859182169063a9059cbb90606401612296565b505050565b60606123657f00000000000000000000000000000000000000000000000000000000000000005f6128b2565b905090565b60606123657f000000000000000000000000000000000000000000000000000000000000000060016128b2565b5f828152600c6020908152604091829020825160608101845281546001600160a01b0381168083526001600160401b03600160a01b909204821694830194909452600190920154909116928101929092526123f157505050565b5f828152600d6020908152604080832084516001600160a01b03168452825291829020825180840190935280548084526001909101546001600160401b0316918301919091528414801561245e575081602001516001600160401b031681602001516001600160401b0316145b1561249b575f838152600d6020908152604080832085516001600160a01b031684529091528120908155600101805467ffffffffffffffff191690555b5050505f908152600c6020526040902080546001600160e01b0319168155600101805467ffffffffffffffff19169055565b6001600160a01b03821615806124f057506003546001600160a01b038381169116145b1561250e5760405163e6c4247b60e01b815260040160405180910390fd5b6001600160a01b0382165f9081526009602052604090208054821515600160401b90910460ff1615150361254157505050565b805481905f90612559906001600160401b031661304f565b82546101009290920a6001600160401b03818102199093169183160217909155815468ff0000000000000000198116600160401b8515159081029182178555604080519385169290941691909117825260208201526001600160a01b038516917fc95e7d1d65a353d2ccb83a11c0d4432d215ca43ccea7e9de743f628f29ce6654910160405180910390a2505050565b5f5f5f8351604103612620576020840151604085015160608601515f1a6126128882858561295b565b95509550955050505061262b565b505081515f91506002905b9250925092565b6001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001663ef55bec686308661267160208701876130e6565b61268160408801602089016130e6565b8861269260608a0160408b016130ff565b6040516001600160e01b031960e08a901b1681526001600160a01b03978816600482015296909516602487015260448601939093526001600160401b03918216606486015216608484015260a483015260ff1660c4820152606084013560e48201526080840135610104820152610124015f604051808303815f87803b15801561271a575f5ffd5b505af115801561272c573d5f5f3e3d5ffd5b506127669250506001600160a01b037f00000000000000000000000000000000000000000000000000000000000000001690508585612303565b5050505050565b6001600160a01b03811615806127a157506001600160a01b0381165f90815260096020526040902054600160401b900460ff165b156127bf5760405163e6c4247b60e01b815260040160405180910390fd5b6003546040516001600160a01b038084169216907f861f5103d7b54d822706d779734d89e263cbc05d639bbe49b0c3832b233cddad905f90a3600380546001600160a01b0319166001600160a01b0392909216919091179055565b5f6112e7612826612a23565b8360405161190160f01b8152600281019290925260228201526042902090565b5f5f60205f8451602086015f885af180612865576040513d5f823e3d81fd5b50505f513d9150811561287c578060011415612889565b6001600160a01b0384163b155b1561182957604051635274afe760e01b81526001600160a01b0385166004820152602401611087565b606060ff83146128cc576128c583612b4c565b90506112e7565b8180546128d89061311f565b80601f01602080910402602001604051908101604052809291908181526020018280546129049061311f565b801561294f5780601f106129265761010080835404028352916020019161294f565b820191905f5260205f20905b81548152906001019060200180831161293257829003601f168201915b505050505090506112e7565b5f80807f7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a084111561299457505f91506003905082612a19565b604080515f808252602082018084528a905260ff891692820192909252606081018790526080810186905260019060a0016020604051602081039080840390855afa1580156129e5573d5f5f3e3d5ffd5b5050604051601f1901519150506001600160a01b038116612a1057505f925060019150829050612a19565b92505f91508190505b9450945094915050565b5f306001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016148015612a7b57507f000000000000000000000000000000000000000000000000000000000000000046145b15612aa557507f000000000000000000000000000000000000000000000000000000000000000090565b612365604080517f8b73c3c69bb8fe3d512ecc4cf759cc79239f7b179b0ffacaa9a75d522b39400f60208201527f0000000000000000000000000000000000000000000000000000000000000000918101919091527f000000000000000000000000000000000000000000000000000000000000000060608201524660808201523060a08201525f9060c00160405160208183030381529060405280519060200120905090565b60605f612b5883612b89565b6040805160208082528183019092529192505f91906020820181803683375050509182525060208101929092525090565b5f60ff8216601f8111156112e757604051632cd44ac360e21b815260040160405180910390fd5b80356001600160401b038116811461215d575f5ffd5b80356001600160a01b038116811461215d575f5ffd5b5f5f5f60608486031215612bee575f5ffd5b83359250612bfe60208501612bb0565b9150612c0c60408501612bc6565b90509250925092565b5f60208284031215612c25575f5ffd5b5035919050565b5f5f60408385031215612c3d575f5ffd5b82359150612c4d60208401612bb0565b90509250929050565b5f60208284031215612c66575f5ffd5b612c6f82612bc6565b9392505050565b5f60e08201905060018060a01b0383511682526001600160401b0360208401511660208301526001600160401b0360408401511660408301526001600160401b0360608401511660608301526080830151608083015260a0830151151560a083015260c0830151612ceb60c084018215159052565b5092915050565b5f81518084525f5b81811015612d1657602081850181015186830182015201612cfa565b505f602082860101526020601f19601f83011685010191505092915050565b60ff60f81b8816815260e060208201525f612d5360e0830189612cf2565b8281036040840152612d658189612cf2565b606084018890526001600160a01b038716608085015260a0840186905283810360c0850152845180825260208087019350909101905f5b81811015612dba578351835260209384019390920191600101612d9c565b50909b9a5050505050505050505050565b5f5f60408385031215612ddc575f5ffd5b612de583612bc6565b946020939093013593505050565b5f5f60408385031215612e04575f5ffd5b612e0d83612bc6565b915060208301358015158114612e21575f5ffd5b809150509250929050565b5f5f60408385031215612e3d575f5ffd5b50508035926020909101359150565b5f5f60408385031215612e5d575f5ffd5b82359150612c4d60208401612bc6565b5f5f5f5f5f5f5f60c0888a031215612e83575f5ffd5b87359650612e9360208901612bb0565b9550612ea160408901612bc6565b9450612eaf60608901612bb0565b9350612ebd60808901612bb0565b925060a08801356001600160401b03811115612ed7575f5ffd5b8801601f81018a13612ee7575f5ffd5b80356001600160401b03811115612efc575f5ffd5b8a6020828401011115612f0d575f5ffd5b602082019350809250505092959891949750929550565b5f5f5f5f848603610100811215612f39575f5ffd5b85359450612f4960208701612bb0565b9350612f5760408701612bc6565b925060a0605f1982011215612f6a575f5ffd5b509295919450926060019150565b5f5f5f5f5f60a08688031215612f8c575f5ffd5b85359450612f9c60208701612bb0565b9350612faa60408701612bb0565b9250612fb860608701612bc6565b9150612fc660808701612bb0565b90509295509295909350565b5f5f5f5f5f5f60c08789031215612fe7575f5ffd5b86359550612ff760208801612bb0565b945061300560408801612bc6565b935061301360608801612bc6565b925061302160808801612bb0565b915061302f60a08801612bb0565b90509295509295509295565b634e487b7160e01b5f52601160045260245ffd5b5f6001600160401b0382166001600160401b0381036130705761307061303b565b60010192915050565b818103818111156112e7576112e761303b565b5f63ffffffff821663ffffffff81036130705761307061303b565b5f600182016130b8576130b861303b565b5060010190565b808201808211156112e7576112e761303b565b634e487b7160e01b5f52602160045260245ffd5b5f602082840312156130f6575f5ffd5b612c6f82612bb0565b5f6020828403121561310f575f5ffd5b813560ff81168114612c6f575f5ffd5b600181811c9082168061313357607f821691505b60208210810361315157634e487b7160e01b5f52602260045260245ffd5b5091905056fea2646970667358221220ceabfaff71329e872cdafefff4e9298ffa6de18bc7e583513c7aa12dedf13c1b64736f6c634300081c0033" as const;
