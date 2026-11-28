// Keep the persisted key and cross-tab lock shared with previously loaded checkouts.
const prefix = "seatrelay:transaction:";

export function isOperationKey(key) {
  return key?.startsWith(prefix) ?? false;
}

export function operationKey(chain, event, wallet, action, subject) {
  return [prefix + chain, event.toLowerCase(), wallet.toLowerCase(), action, subject].join("/");
}

export function readOperation(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export function saveOperation(key, operation) {
  localStorage.setItem(key, JSON.stringify(operation));
}

export function finishOperation(key) {
  localStorage.removeItem(key);
}

export function pendingOperations(chain, wallet) {
  const result = [];
  if (!wallet) return result;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix + chain + "/")) continue;
      const record = readOperation(key);
      if (record?.wallet?.toLowerCase() === wallet.toLowerCase()) result.push({ key, ...record });
    }
  } catch {
    // A browser with storage disabled cannot recover a submitted transaction.
  }
  return result;
}

export async function withOperationLock(key, run) {
  if (!navigator.locks) return run();
  return navigator.locks.request(key, { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error("This transaction is already open in another tab.");
    return run();
  });
}

export class PendingTransaction extends Error {}
export class RevertedTransaction extends Error {}

export async function waitForTransaction(request, hash, confirmations, progress) {
  for (let attempt = 0; attempt < 12; attempt++) {
    let receipt;
    try {
      receipt = await request(`/transactions/${hash}`);
    } catch {
      throw new PendingTransaction("Receipt unavailable. Reconnect and resume the saved transaction.");
    }
    progress(receipt.confirmations);
    if (receipt.confirmations >= confirmations) {
      if (receipt.state === "reverted") throw new RevertedTransaction("Transaction reverted. Open Receipts to review the saved hash.");
      if (receipt.state === "success") return receipt;
    }
    await new Promise((resolve) => setTimeout(resolve, 850));
  }
  throw new PendingTransaction("Transaction is pending. Resume it here when the wallet or network is ready.");
}
