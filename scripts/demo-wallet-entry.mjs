import { formatUnits, hexToString, isHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

// A testnet wallet that lives in this browser. It signs messages and typed data after the visitor approves each
// request in the page, and it never sends transactions: SeatRelist's relayer and queue worker pay all gas.
const STORAGE_KEY = "seatrelist.demo-wallet.v1";

function storedKey() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && isHex(saved.privateKey) && saved.privateKey.length === 66) return saved;
  } catch {}
  return undefined;
}

function saveKey(value) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(value)); } catch {}
}

export function hasDemoWallet() {
  return Boolean(storedKey());
}

export function forgetDemoWallet() {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
}

function providerError(code, message) {
  return Object.assign(new Error(message), { code });
}

// EIP-712 JSON carries integers as strings. Convert every integer field to a bigint for viem.
function typedValue(types, type, value) {
  if (type.endsWith("]")) return value.map((item) => typedValue(types, type.slice(0, type.lastIndexOf("[")), item));
  if (types[type]) return Object.fromEntries(types[type].map(({ name, type: field }) => [name, typedValue(types, field, value[name])]));
  if (/^u?int\d*$/.test(type)) return BigInt(value);
  return value;
}

function parseTypedData(json) {
  const parsed = typeof json === "string" ? JSON.parse(json) : json;
  const { EIP712Domain, ...types } = parsed.types;
  const domain = { ...parsed.domain };
  if (domain.chainId !== undefined) domain.chainId = Number(domain.chainId);
  return { domain, types, primaryType: parsed.primaryType, message: typedValue(types, parsed.primaryType, parsed.message) };
}

const tokenPrimaryTypes = new Set(["ReceiveWithAuthorization", "TransferWithAuthorization"]);

/** Plain-language rows for the approval dialog. Unknown requests still show every field. */
export function describeTypedData(typed, labels = {}) {
  const { domain, primaryType, message } = typed;
  const when = (seconds) => new Date(Number(seconds) * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const name = (value) => labels[String(value).toLowerCase()] ?? value;
  if (tokenPrimaryTypes.has(primaryType)) {
    return {
      title: "Pay with tUSD8",
      summary: `Lets ${name(message.to)} collect exactly ${formatUnits(message.value, 6)} tUSD8 from this wallet, once.`,
      rows: [
        ["Amount", `${formatUnits(message.value, 6)} tUSD8`],
        ["Paid to", name(message.to)],
        ["Usable until", when(message.validBefore)],
        ["Token", `${domain.name} on chain ${domain.chainId}`],
      ],
    };
  }
  if (primaryType === "WaitlistUpdate") {
    return {
      title: message.join ? "Join the waitlist" : "Leave the waitlist",
      summary: "A signature, not a payment. The queue operator records your place on chain and pays the gas.",
      rows: [["Event", name(domain.verifyingContract)], ["Category", String(message.tierId)], ["Valid until", when(message.deadline)]],
    };
  }
  if (primaryType === "StandbyRevocation") {
    return {
      title: "Turn off auto-buy",
      summary: "Cancels your signed auto-buy permission. You keep your place in line.",
      rows: [["Event", name(domain.verifyingContract)], ["Category", String(message.tierId)], ["Valid until", when(message.deadline)]],
    };
  }
  return {
    title: primaryType,
    summary: "Review every field before signing.",
    rows: Object.entries(message).map(([key, value]) => [key, String(value)]),
  };
}

export function createDemoWallet({ chainId, rpc, approve }) {
  let saved = storedKey();
  if (!saved) {
    saved = { privateKey: generatePrivateKey(), createdAt: Date.now() };
    saveKey(saved);
  }
  const account = privateKeyToAccount(saved.privateKey);
  const chainHex = "0x" + Number(chainId).toString(16);
  const listeners = new Map();
  const own = (value) => typeof value === "string" && value.toLowerCase() === account.address.toLowerCase();

  async function confirm(details) {
    if (!await approve(details)) throw providerError(4001, "Signature declined in the demo wallet.");
  }

  const provider = {
    isSeatRelistDemo: true,
    address: account.address,
    createdAt: saved.createdAt,
    on(event, handler) { listeners.set(handler, event); },
    removeListener(event, handler) { listeners.delete(handler); },
    async request({ method, params = [] }) {
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return [account.address];
        case "eth_chainId":
          return chainHex;
        case "wallet_switchEthereumChain":
          if (String(params[0]?.chainId).toLowerCase() !== chainHex) throw providerError(4902, "The demo wallet only uses QDay Aevum Testnet.");
          return null;
        case "wallet_addEthereumChain":
          return null;
        case "personal_sign": {
          const [message, signer] = params;
          if (!own(signer)) throw providerError(4100, "The demo wallet can only sign for its own address.");
          const text = isHex(message) ? hexToString(message) : String(message);
          await confirm({ title: "Sign in", summary: "Proves you control this demo wallet. No payment, no transaction.", rows: [["Message", text]] });
          return account.signMessage({ message: isHex(message) ? { raw: message } : message });
        }
        case "eth_signTypedData_v4": {
          const [signer, json] = params;
          if (!own(signer)) throw providerError(4100, "The demo wallet can only sign for its own address.");
          const typed = parseTypedData(json);
          if (Number(typed.domain.chainId ?? chainId) !== Number(chainId)) throw providerError(4901, "Signature request for another network.");
          await confirm({ ...describeTypedData(typed, provider.labels), typed });
          return account.signTypedData(typed);
        }
        case "eth_sendTransaction":
          throw providerError(4200, "The demo wallet holds no gas and cannot send transactions. Use the gas-free option.");
        default:
          return rpc(method, params);
      }
    },
    labels: {},
  };
  return provider;
}
