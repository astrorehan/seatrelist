const workerLabels = {
  ready: "Active", disabled: "Disabled",
  "operator-mismatch": "Queue paused. Worker uses a different wallet from this event’s queue operator.",
  degraded: "RPC or worker error", stalled: "A pending queue transaction is stalled",
};

function localTime(seconds) {
  if (!seconds) return "";
  const instant = new Date(seconds * 1000);
  return new Date(instant.valueOf() - instant.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}

function details(field, prefix) {
  const day = field(prefix + "start").value;
  const time = field(prefix + "time").value;
  if (time && !day) throw new Error("Choose the event date for this start time.");
  return {
    startsAt: time ? Math.floor(new Date(day + "T" + time).valueOf() / 1000) : null,
    sessionDate: time ? "" : day,
    program: field(prefix + "program-input").value,
    venue: field(prefix + "venue").value,
    description: field(prefix + "notes").value,
  };
}

export function organizerActions(context) {
  const {
    field, request, signIn, eventPath, selectedEvent, getAccount, getWorker, getAdmin, date, formatPrice,
    renderFields, send, finishAction, registerCreated, setState, updateControls, refreshDetails,
  } = context;

  async function change(section, method, value) {
    const path = `${eventPath()}/admin/${section}`;
    const token = await signIn();
    const signer = getAccount();
    const result = await request(path, method, value, token);
    if (result.requests) {
      if (path !== `${eventPath()}/admin/${section}` || signer !== getAccount()) {
        throw new Error("Select the original event and organizer wallet to update the waitlist.");
      }
      await send("waitlist-admin", { requests: result.requests });
    }
    return result;
  }

  async function load() {
    const token = await signIn();
    const path = eventPath();
    const signer = getAccount();
    const [{ create }, admin] = await Promise.all([
      request("/organizer/permissions", "GET", undefined, token),
      request(`${path}/admin`, "GET", undefined, token).catch((error) => {
        if (error.status !== 403) throw error;
        return null;
      }),
    ]);
    if (path !== eventPath() || signer !== getAccount()) return;
    setState(admin, create);
    field("new-treasury").value ||= signer;
    field("new-operator").value ||= getWorker() ?? "";
    const escrow = admin?.escrow;
    const funding = admin?.refundFunding;
    const needsFunding = !escrow && funding?.authorized === false;
    let status = "This wallet has no role on the selected event. Switch to its organizer or treasury wallet.";
    if (admin?.canManage && admin.canFund) {
      status = escrow ? "Organizer and treasury connected. Manage the event and view escrow."
        : needsFunding ? "Organizer and treasury connected. Manage the event and authorize refund funding."
          : "Organizer and treasury connected. Manage the event and view its balances.";
    } else if (admin?.canManage) {
      status = "Organizer connected. Manage event access, roles, and cancellation.";
    } else if (admin?.canFund) {
      status = escrow ? "Treasury wallet connected. View the escrow balance and when proceeds can be released."
        : needsFunding ? "Treasury wallet connected. Authorize the funds for ticket refunds."
          : "Treasury wallet connected. View the event’s balances.";
    }
    field("admin-status").textContent = status;
    field("admin-status").dataset.state = admin ? "connected" : "restricted";
    if (!admin) {
      field("admin-health").replaceChildren();
      field("admin-metrics").replaceChildren();
      return;
    }
    renderFields(field("admin-metrics"), [
      ["Waiting", admin.backlog.waiting], ["Assigning", admin.backlog.assigning],
      ["Reserved", admin.backlog.reserved], ["Purchased", admin.backlog.purchased],
      ["Expired", admin.backlog.expired], ["Restricted", admin.backlog.restricted],
    ], { grouped: true });
    renderFields(field("admin-health"), [
      ["Organizer", admin.organizer], ["Treasury", admin.treasury], ["Queue operator", admin.operator],
      ...(admin.workerAddress ? [["Worker signer", admin.workerAddress]] : []),
      ["Operator gas", admin.operatorGas], ["Worker", workerLabels[admin.worker] ?? admin.worker],
      ["Indexed block", admin.cursor?.block ?? "Waiting for chain"],
      ...(admin.issue ? [["Latest issue", admin.issue]] : []),
      ...(admin.pending ? [["Pending queue transaction", admin.pending.hash],
        ["Pending event", admin.pending.event], ["Pending nonce", admin.pending.nonce],
        ...(admin.pending.signer ? [["Pending signer", admin.pending.signer]] : []),
        ["Pending since", admin.pending.createdAt ? date(admin.pending.createdAt / 1000) : "Unknown"],
        ["Recovery command", `pnpm cli queue-recover ${admin.pending.event}`]] : []),
    ]);
    renderFields(field("admin-gates"), admin.gates.map(({ address, epoch, enabled }) => [
      `Gate · epoch ${epoch}`, `${enabled ? "Enabled" : "Revoked"} · ${address}`,
    ]));
    const event = selectedEvent();
    const [day, time] = localTime(event.details?.startsAt).split("T");
    field("event-start").value = day || event.details?.sessionDate || "";
    field("event-time").value = time ?? "";
    field("event-program-input").value = event.details?.program ?? "";
    field("event-venue").value = event.details?.venue ?? "";
    field("event-notes").value = event.details?.description ?? "";
    field("event-admission-editor").replaceChildren(...event.categories.map((name, i) => {
      const group = field("category-admission-fields").content.firstElementChild.cloneNode(true);
      group.querySelector("legend").textContent = name;
      for (const input of group.querySelectorAll("input")) {
        input.value = event.details?.admission?.[i]?.[input.name] ?? "";
      }
      return group;
    }));
    field("access-restricted").checked = admin.restricted;
    field("import-tier").replaceChildren(new Option("Invite only", ""), ...event.categories.map((name, index) =>
      new Option(name, String(index + 1))));
    field("invited-wallet").replaceChildren(new Option("Choose a wallet", ""), ...admin.wallets.map((wallet) => new Option(wallet, wallet)));
    field("confirm-cancel").checked = false;
    const total = `${formatPrice(admin.refundableAmount ?? 0)} tUSD8`;
    const cancellationDeadline = admin.cancellation?.deadline ?? admin.state.checkInOpen;
    const tUSD8 = (value) => `${formatPrice(value)} tUSD8`;
    field("refund-tickets").hidden = !admin.state.cancelled;
    field("escrow-status").hidden = !escrow;
    renderFields(field("escrow-status"), escrow ? [
      ["Held in escrow", tUSD8(escrow.held)], ["From ticket sales", tUSD8(escrow.primaryProceeds)],
      ["Backing imported tickets", tUSD8(escrow.importBacking)],
      ["Service fee on release", escrow.serviceFeeBps ? `${tUSD8(escrow.fee)} (${escrow.serviceFeeBps / 100}% of ticket sales)` : "None"],
      ...(!admin.state.cancelled ? [["Release available from", date(escrow.releaseAt ?? cancellationDeadline)]] : []),
    ] : []);
    const windowClosed = Number(admin.state.time) >= Number(cancellationDeadline);
    const closes = (event.version ?? 1) >= 6;
    let refundStatus;
    if (admin.state.cancelled) {
      refundStatus = `Event cancelled. ${total} remains claimable by current holders.`;
    } else if (escrow && windowClosed) {
      refundStatus = escrow.releasable
        ? `Cancellation has closed. Anyone can release ${tUSD8(BigInt(escrow.held) - BigInt(escrow.fee))} to the treasury${BigInt(escrow.fee) ? ` and ${tUSD8(escrow.fee)} to the service fee recipient` : ""}.`
        : "Cancellation has closed. There are no proceeds to release.";
    } else if (escrow) {
      const policy = admin.cancellation?.hasAdmissions ? "Cancellation closed after the first attendee checked in."
        : closes ? "You can cancel until check-in closes, provided nobody has checked in." : "You can cancel until check-in opens.";
      refundStatus = `The contract holds ${total} in escrow. ${policy} Proceeds can be released when check-in ${closes ? "closes" : "opens"}.`;
    } else {
      refundStatus = windowClosed ? "Cancellation closed when check-in opened."
        : funding?.hasFunds === false ? `The treasury needs ${total} in its wallet before the organizer can cancel.`
          : funding?.authorized ? `Refund funding authorized. The organizer can cancel and fund ${total} in refunds.`
            : admin.canFund && admin.canManage ? `Approve ${total} from your treasury wallet before confirming cancellation.`
              : `The treasury must authorize ${total}. After approval, the organizer can cancel the event and fund refunds.`;
    }
    field("refund-status").textContent = refundStatus;
    updateControls();
  }

  return {
    admin: load,
    async "event-details"() {
      const event = selectedEvent();
      const admission = Array.from(field("event-admission-editor").children, (group) => ({
        seating: group.elements.seating.value, access: group.elements.access.value,
      }));
      const { details: updated } = await change("details", "PUT", { ...details(field, "event-"), admission });
      event.details = updated;
      if (event === selectedEvent()) refreshDetails();
      return "Event details saved.";
    },
    async role() {
      const action = field("role-change").value;
      const roleWallet = field("role-wallet").value.trim();
      await send(action === "operator" ? "queue-operator" : "gate-role", { roleWallet, enabled: action === "enable" });
      await load();
      return getAdmin()?.worker === "operator-mismatch" ? `${workerLabels["operator-mismatch"]} Configure the wallet for the worker or set its queue role to a configured wallet.`
        : "Role updated on chain. The confirmed gate list may take a block to refresh.";
    },
    async access() {
      await change("access", "PUT", { restricted: field("access-restricted").checked });
      await load();
      return "Waitlist access updated.";
    },
    async import() {
      const wallets = field("import-wallets").value.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
        .filter((line, index) => index > 0 || !/^wallet(?:,|$)/i.test(line))
        .map((line) => {
          const [wallet, reference, ...extra] = line.split(",").map((part) => part.trim());
          if (extra.length) throw new Error("Use wallet,reference on each line.");
          return { wallet, reference };
        });
      const tierId = field("import-tier").value || null;
      const { allowed, enrolled } = await change("import", "POST", { wallets, tierId });
      field("import-wallets").value = "";
      await load();
      const added = enrolled !== undefined ? ` Added ${enrolled} to the waitlist in file order.`
        : tierId ? " New entries joined the waitlist in file order." : "";
      return `Imported ${allowed} wallet(s).${added}`;
    },
    async "remove-wallet"() {
      await change("access", "DELETE", { wallet: field("invited-wallet").value });
      await load();
      return "Invitation removed.";
    },
    async "import-tickets"() {
      if (!field("confirm-ticket-import").checked) throw new Error("Confirm that the original tickets have been voided.");
      return finishAction("import-tickets", await send("import-tickets", { csv: field("ticket-import-csv").value }));
    },
    async report() {
      const report = await change("report", "GET");
      renderFields(field("report-totals"), [
        ["Primary sales", `${report.primaryUSD8} tUSD8`], ["Resale payouts", `${report.resaleUSD8} tUSD8`],
        ...((selectedEvent().version ?? 1) >= 4 ? [["Replacement tickets", report.importedTickets]] : []),
        ...((selectedEvent().version ?? 1) >= 3 ? [["Standby purchases", report.standbyPurchases]] : []),
        ...(report.agentPurchases ? [["Verified agent purchases", report.agentPurchases]] : []),
        ["Cancellation funding", `${report.fundedUSD8} tUSD8`], ["Refunded", `${report.refundUSD8} tUSD8`],
        ["Check-ins", report.evidence.reduce((total, entry) => total + entry.checkIns.length, 0)],
        ["Indexed block", report.asOfBlock ?? "Waiting for chain"],
      ]);
    },
    async export() {
      const endpoint = `${eventPath()}/admin/report?format=csv`;
      const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${await signIn()}` } });
      if (!response.ok) throw new Error("Report export is unavailable. Refresh the organizer tools and try again.");
      const download = document.createElement("a");
      download.href = URL.createObjectURL(await response.blob());
      download.download = "seatrelist-report.csv";
      download.click();
      setTimeout(() => URL.revokeObjectURL(download.href), 1000);
    },
    async "fund-cancellation"() {
      if (!getAdmin()?.canFund) throw new Error("Connect the treasury wallet.");
      await send("fund-cancellation", {});
      await load();
      if (getAdmin()?.refundFunding?.authorized) return "Refund funding authorized. The organizer can cancel and fund refunds.";
      return "Treasury approval confirmed. Open organizer tools to refresh the funding status.";
    },
    async "release-proceeds"() {
      await send("release-proceeds", {});
      await load();
      return "Proceeds released to the treasury.";
    },
    async "cancel-event"() {
      if (!field("confirm-cancel").checked) throw new Error("Confirm that you want to close this event and open refund claims.");
      await send("cancel-event", {});
      await load();
      return "Event cancelled. Current holders can claim refunds from My tickets.";
    },
    async "create-event"() {
      const admission = [];
      const categories = field("new-categories").value.trim().split(/\r?\n/).filter(Boolean).map((line) => {
        const [category, seating = "", access = "", ...extraTerms] = line.split("|").map((part) => part.trim());
        const [name, price, capacity, ...extra] = category.split(",").map((part) => part.trim());
        if (!name || !price || !capacity || extra.length || extraTerms.length) throw new Error("Use name,price,capacity with optional | seating | access for each category.");
        admission.push({ seating, access });
        return { name, price, capacity: Number(capacity) };
      });
      const result = await send("create-event", {
        name: field("new-name").value,
        details: { ...details(field, "new-"), admission },
        treasury: field("new-treasury").value,
        operator: field("new-operator").value,
        gates: field("new-gates").value.split(/\s+/).filter(Boolean),
        categories,
        saleSeconds: Number(field("new-sale").value),
        resaleSeconds: Number(field("new-resale").value),
        checkInSeconds: Number(field("new-checkin").value),
        maxOfferSeconds: Number(field("new-offer").value),
      });
      return registerCreated(result.event);
    },
  };
}
