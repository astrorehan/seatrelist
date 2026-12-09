// "Try to scalp": runs each attack on the server as eth_call against the live event contract and shows the revert.
const short = (value) => /^0x[\da-f]{40}$/i.test(value) ? `${value.slice(0, 6)}…${value.slice(-4)}` : value;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(href, text) {
  const anchor = element("a", "text-link", text);
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

export function mountLab(root, { request, event, explorer, names = {} }) {
  const list = root.querySelector("#lab-attacks");
  const status = root.querySelector("#lab-status");
  const runAll = root.querySelector("#lab-run-all");
  const label = (value) => names[String(value).toLowerCase()] ?? short(value);
  const cards = new Map();
  let running = 0;

  const eventLine = root.querySelector("#lab-event");
  eventLine.replaceChildren("Target: ", link(`${explorer}/address/${event.address}`, `${event.name} · ${short(event.address)}`));

  // Six pips above the buttons: grey until tried, green when the contract refuses, blue while running.
  const pips = root.querySelector("#lab-pips");
  const scoreText = root.querySelector("#lab-score-text");
  function score() {
    const states = [...cards.values()].map((card) => card.dataset.state ?? "idle");
    pips?.replaceChildren(...states.map((state) => {
      const pip = element("span", "lab-pip");
      pip.dataset.state = state;
      return pip;
    }));
    const refused = states.filter((state) => state === "refused").length;
    const tried = states.filter((state) => state !== "idle" && state !== "running").length;
    if (scoreText) scoreText.textContent = !tried ? `0 of ${states.length} tried`
      : refused === states.length ? `All ${states.length} refused by the contract` : `${refused} of ${tried} tried so far refused`;
  }

  function setStatus(text, state) {
    status.hidden = !text;
    status.textContent = text ?? "";
    if (state) status.dataset.state = state;
    else delete status.dataset.state;
  }

  function render(card, result) {
    Object.assign(names, result.names);
    const output = card.querySelector(".lab-result");
    const calls = element("ol", "lab-calls");
    for (const call of result.calls) {
      const item = element("li", "lab-call");
      item.dataset.outcome = call.outcome;
      const head = element("div", "lab-call-head");
      head.append(
        element("span", `candy-pill ${call.outcome === "refused" ? "candy-green" : "candy-cobalt"}`,
          call.outcome === "refused" ? `Refused · ${call.error}` : "Would succeed"),
        element("span", "lab-call-label", call.label),
      );
      item.append(head, element("code", "lab-call-code", call.call));
      item.append(element("p", "muted lab-call-route", `from ${label(call.from)} → ${label(call.to)}`));
      if (call.reason) item.append(element("p", "lab-call-reason", call.reason));
      if (call.simulated) item.append(element("p", "muted lab-call-simulated", `Simulation: ${call.simulated}`));
      calls.append(item);
    }
    const facts = element("dl", "result-fields lab-facts");
    for (const { label: name, value } of result.facts) {
      const detail = element("dd", /^0x[\da-f]{40}$/i.test(value) || /^0x[\da-f]{64}$/i.test(value) ? "text-mono" : "");
      if (/^0x[\da-f]{64}$/i.test(value)) detail.append(link(`${explorer}/tx/${value}`, short(value.slice(0, 10)) + "…"));
      else if (/^0x[\da-f]{40}$/i.test(value)) detail.append(link(`${explorer}/address/${value}`, short(value)));
      else if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value)) detail.textContent = new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
      else detail.textContent = value;
      facts.append(element("dt", "", name), detail);
    }
    const verdict = element("p", "lab-verdict", result.verdict);
    const block = element("p", "muted lab-block");
    block.append("Checked at block ", link(`${explorer}/block/${result.block}`, `#${Number(result.block).toLocaleString()}`), ".");
    output.replaceChildren(calls, facts, verdict, block);
    output.hidden = false;
    card.dataset.state = result.calls.some(({ outcome }) => outcome === "refused") ? "refused" : "allowed";
  }

  async function run(id) {
    const card = cards.get(id);
    const button = card.querySelector("button");
    button.disabled = true;
    button.textContent = "Running on Aevum…";
    card.dataset.state = "running";
    running++;
    score();
    try {
      render(card, await request(`/events/${event.address}/scalper-lab/${id}`, "POST", {}));
      button.textContent = "Run again";
    } catch (error) {
      const output = card.querySelector(".lab-result");
      output.replaceChildren(element("p", "message", error.message ?? "The attack could not run. Try again."));
      output.hidden = false;
      card.dataset.state = "error";
      button.textContent = "Try again";
    } finally {
      button.disabled = false;
      running--;
      runAll.disabled = running > 0;
      score();
    }
  }

  async function load() {
    setStatus("Loading attacks…", "pending");
    try {
      const { attacks, scalper } = await request(`/events/${event.address}/scalper-lab`);
      names[scalper.toLowerCase()] = "attacker wallet";
      list.replaceChildren(...attacks.map((attack, index) => {
        const card = element("li", "lab-attack desk-panel");
        card.dataset.attack = attack.id;
        const head = element("div", "lab-attack-head");
        head.append(element("span", "lab-number", String(index + 1)), element("h3", "", attack.title));
        const button = element("button", "button button-outline button-small", "Run against the live contract");
        button.type = "button";
        button.addEventListener("click", () => void run(attack.id));
        const output = element("div", "lab-result");
        output.hidden = true;
        card.append(head, element("p", "lab-attempt", attack.attempt), button, output);
        cards.set(attack.id, card);
        return card;
      }));
      setStatus();
      score();
      runAll.disabled = false;
    } catch (error) {
      setStatus(error.message ?? "Attacks could not be loaded.", "error");
    }
  }

  runAll.disabled = true;
  runAll.addEventListener("click", async () => {
    runAll.disabled = true;
    setStatus("Running six attacks against the live contract…", "pending");
    await Promise.all([...cards.keys()].map(run));
    const refused = [...cards.values()].filter((card) => card.dataset.state === "refused").length;
    // The pips already show the count, so the message says what to look at next.
    setStatus(refused === cards.size
      ? `All ${cards.size} attacks refused. Each card shows the exact rule that stopped it.`
      : `${refused} of ${cards.size} attacks refused. Open the cards that were not refused to see why.`, refused === cards.size ? "success" : "error");
  });
  return load();
}
