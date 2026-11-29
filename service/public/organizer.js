const workerLabels = {
  ready: "Active", disabled: "Disabled", "operator-mismatch": "Connected worker uses a different wallet",
  degraded: "RPC or worker error", stalled: "Pending reservation is stalled",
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
    renderFields, send, registerCreated, setState, updateControls, refreshDetails,
  } = context;

  async function change(section, method, value) {
    const path = `${eventPath()}/admin/${section}`;
    const token = await signIn();
    return request(path, method, value, token);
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
    field("admin-status").textContent = admin?.canManage ? "Organizer connected." :
      admin?.canFund ? "Treasury wallet connected." : "This wallet has no role on the selected event.";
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
      ["Operator gas", admin.operatorGas], ["Worker", workerLabels[admin.worker] ?? admin.worker],
      ["Indexed block", admin.cursor?.block ?? "Waiting for chain"],
      ...(admin.issue ? [["Latest issue", admin.issue]] : []),
      ...(admin.pending ? [["Pending reservation", admin.pending.hash],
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
    field("refund-status").textContent = admin.state.cancelled
      ? `Cancelled · ${formatPrice(admin.refundableAmount)} tUSD8 remains claimable by current holders.`
      : Number(admin.state.time) >= Number(admin.state.checkInOpen) ? "Cancellation closed when check-in opened."
        : `The treasury must fund ${formatPrice(admin.refundableAmount ?? 0)} tUSD8 before the event can be cancelled.`;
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
      return "Role updated on chain. The confirmed gate list may take a block to refresh.";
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
      const { allowed, enrolled } = await change("import", "POST", { wallets, tierId: field("import-tier").value || null });
      field("import-wallets").value = "";
      await load();
      return `Imported ${allowed} wallet(s). Added ${enrolled} to the waitlist in file order.`;
    },
    async "remove-wallet"() {
      await change("access", "DELETE", { wallet: field("invited-wallet").value });
      await load();
      return "Invitation removed.";
    },
    async report() {
      const report = await change("report", "GET");
      renderFields(field("report-totals"), [
        ["Primary sales", `${report.primaryUSD8} tUSD8`], ["Resale payouts", `${report.resaleUSD8} tUSD8`],
        ...(selectedEvent().version === 3 ? [["Standby purchases", report.standbyPurchases]] : []),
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
      return "Treasury funding approved. The organizer can now cancel the event.";
    },
    async "cancel-event"() {
      if (!field("confirm-cancel").checked) throw new Error("Confirm that you want to close this event and fund refunds.");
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
