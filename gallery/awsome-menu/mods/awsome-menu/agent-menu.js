import { div } from "gpui-kit";
import { agents, panes, terminals, run, openOverlay, props, window, notify } from "herdr";
import { keyFor } from "./menu.js";
import { confirmView, confirmHeight, confirmKey, CONFIRM } from "./confirm.js";
import { agentItems } from "./agent-entries.js";

const NAME = "awsome-menu";
const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;
const MONO = "JetBrains Mono";

function agentFacts(agent, term, terms, all, address) {
  const parent = term?.parent || null;
  const pane = agent?.pane || all.find((p) => p.terminal === address)?.pane || null;
  const parentTerm = terms.find((t) => t.address === parent);
  const paneEntry = all.find((p) => p.pane === pane);
  return {
    pane,
    parent,
    parentName: parentTerm?.name || parent || "",
    pinned: agent ? agent.pinned : Boolean(term?.labels?.["herdr.pinned"]),
    cwd: paneEntry?.cwd ?? null,
  };
}

export function readAgent(address) {
  const agent = agents().find((a) => a.address === address) ?? null;
  const terms = terminals();
  const term = terms.find((t) => t.address === address) ?? null;
  if (!agent && !term) return null;
  return {
    name: agent?.title || term?.name || agent?.program?.name || address,
    status: agent?.status ?? term?.status ?? null,
    facts: agentFacts(agent, term, terms, panes(), address),
  };
}

export const killText = (status) => ({ names: [], note: status === "blocked" ? "It needs you. Closing stops it." : "It is working. Closing stops it." });

export function agentAct(e, terminal, r, cx) {
  const { pane, pinned, cwd } = r.facts;
  if (e.act === "focus") run("agent.focus", { terminal });
  else if (e.act === "split") run("terminal.keep", { terminal, place: "right" });
  else if (e.act === "keep") run("terminal.keep", { terminal, place: "tab" });
  else if (e.act === "rename") run("pane.rename", { pane });
  else if (e.act === "pin") run("terminal.pin", { terminal, pinned: !pinned });
  else if (e.act === "park") run("terminal.park", { terminal });
  else if (e.act === "copy") {
    cx.write_to_clipboard(cwd);
    notify({ title: "Copied", body: cwd, level: "info", timeout: 2000 });
  } else if (e.act === "close") {
    if (e.ask)
      openOverlay({
        mod: NAME,
        kind: "dialog",
        width: CONFIRM.width,
        height: confirmHeight(killText(r.status)),
        props: { scope: "killagent", terminal },
      });
    else run("terminal.kill", { terminal });
  }
}

export function agentEntries() {
  const terminal = props()?.terminal;
  const r = readAgent(terminal);
  if (!r) return [];
  const mac = window()?.platform === "macos";
  return agentItems({ ...r.facts, status: r.status }).map((e) => {
    if (e === "-") return e;
    const keys = e.act === "rename" ? keyFor("pane.rename", mac) : null;
    return { ...e, icon: e.icon && (e.icon.includes("/") ? e.icon : UI(e.icon)), keys, run: (cx) => agentAct(e, terminal, r, cx) };
  });
}

export function renderKillAgent(view) {
  const terminal = props()?.terminal;
  const r = readAgent(terminal);
  const text = killText(r?.status);
  const size = { width: CONFIRM.width, height: confirmHeight(text) };
  const yes = () => {
    view.dismiss();
    run("terminal.kill", { terminal });
  };
  return div()
    .w(size.width)
    .h(size.height)
    .track_focus(view.handle)
    .on_size_change((s) =>
      view.reportRendered({ scope: "killagent", width: Math.round(s.width), height: Math.round(s.height), expected: size, at: Date.now() }),
    )
    .on_key_down((ev, cx) => {
      if (confirmKey(ev.key, yes, () => view.dismiss())) cx.stop_propagation();
    })
    .child(
      confirmView({
        id: `${NAME}-killagent`,
        title: `Close ${r?.name ?? "agent"}?`,
        ...text,
        action: "Close agent",
        danger: true,
        onConfirm: yes,
        onCancel: () => view.dismiss(),
        mono: MONO,
      }),
    );
}
