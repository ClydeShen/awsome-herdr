import { InputState } from "gpui-base";
import { checking, closeOverlay, notify, panes, props, run, setShared, shared, terminals, window } from "herdr";
import {
  checkWorktreeDirty,
  createWorktree,
  enrichWorktrees,
  findCleanableMergedWorktrees,
  formatWorktreesChip,
  loadWorktreesSnapshot,
  pathsEqual,
  pruneWorktrees,
  removeWorktree,
} from "./worktrees-git.js";
import { renderWorktreesPopup } from "./worktrees-view.js";

const WORKTREE_ICON = "mods/awsome-statusline/icons/worktree.svg";
const WORKTREES_SYNC = "awsome-statusline.worktrees-sync";
const POLL_MS = 30_000;
const POPUP_WIDTH = 384;

function popupHeight(activeCount, prunableCount, mergedCount = 0) {
  const listH = Math.max(1, activeCount) * 44 + Math.max(0, activeCount - 1) * 2;
  const footH = (prunableCount > 0 ? 40 : 0) + (mergedCount > 0 ? 40 : 0);
  return Math.min(440, Math.max(216, 52 + listH + footH + 16));
}

function broadcastSnapshot(state, cwd, machine) {
  setShared(WORKTREES_SYNC, {
    at: Date.now(),
    cwd,
    machine,
    repo: state.repo,
    active: state.active,
    prunable: state.prunable,
  });
}

function isStaleContext(state, cwd, machine) {
  return state.closed || state.cwd !== cwd || (state.machine ?? null) !== machine;
}

async function fetchWorktreeState(state, cwd, machine, opts, cx) {
  const snap = await loadWorktreesSnapshot(cwd, machine);
  if (isStaleContext(state, cwd, machine)) return;
  state.repo = snap?.repo ?? null;
  state.active = snap?.active ?? [];
  state.prunable = snap?.prunable ?? [];
  if (opts.broadcast) broadcastSnapshot(state, cwd, machine);
  cx.notify();
  if (!opts.enrich || !snap?.active?.length) return;
  const detailed = await enrichWorktrees(snap, machine);
  if (isStaleContext(state, cwd, machine)) return;
  state.active = detailed.active;
  if (opts.broadcast) broadcastSnapshot(state, cwd, machine);
}

function runLoad(state, cx, opts = {}) {
  const { broadcast = false, enrich = false } = opts;
  if (state.loading) {
    state.pendingOpts = {
      broadcast: broadcast || Boolean(state.pendingOpts?.broadcast),
      enrich: enrich || Boolean(state.pendingOpts?.enrich),
    };
    return;
  }
  const cwd = state.cwd;
  const machine = state.machine ?? null;
  if (!cwd) {
    state.repo = null;
    state.active = [];
    state.prunable = [];
    cx.notify();
    return;
  }
  state.loading = true;
  state.pendingOpts = null;
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      await fetchWorktreeState(state, cwd, machine, { broadcast, enrich }, cx);
    } finally {
      state.loading = false;
      cx.notify();
      if (!state.closed && state.pendingOpts) runLoad(state, cx, state.pendingOpts);
    }
  });
}

function schedulePoll(state, cx) {
  state.pollTimer?.cancel();
  state.pollTimer = cx.timer.after(POLL_MS, (cx) => {
    state.pollTimer = null;
    if (state.closed) return;
    if (window()?.active !== false && state.cwd) runLoad(state, cx);
    schedulePoll(state, cx);
  });
}

function openCreateBar(state, cx) {
  state.creating = true;
  state.createText = "";
  state.error = "";
  state.confirm = null;
  state.input = InputState.new({ value: "", placeholder: "Branch name" });
  state.inputFocused = true;
  state.input.on("change", (_e, cx) => {
    state.createText = state.input.value();
    state.error = "";
    cx.notify();
  });
  state.input.on("submit", (_e, cx) => submitCreate(state, cx));
  state.input.on("focus", (_e, cx) => {
    state.inputFocused = true;
    cx.notify();
  });
  state.input.on("blur", (_e, cx) => {
    state.inputFocused = false;
    cx.notify();
  });
  cx.notify();
  cx.timer.after(40, () => {
    if (!state.closed && state.creating) state.input?.focus();
  });
}

function closeCreateBar(state, cx) {
  state.creating = false;
  state.createText = "";
  state.error = "";
  state.input = null;
  state.focus?.focus();
  cx.notify();
}

function submitCreate(state, cx) {
  if (state.busy || !state.repo) return;
  const branch = state.createText.trim();
  if (!branch) {
    state.error = "Enter a branch name.";
    cx.notify();
    return;
  }
  state.busy = true;
  state.error = "";
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await createWorktree({ repo: state.repo, branch, machine: state.machine });
    if (state.closed) return;
    state.busy = false;
    if (!res.ok) {
      state.error = res.error;
      cx.notify();
      return;
    }
    notify({ title: "Created worktree", body: res.branch, level: "info", timeout: 2500 });
    if ((state.createTarget ?? "split") === "split") {
      run("terminal.open", { folder: res.path, place: "right" });
    } else {
      run("space.new", { folder: res.path, machine: state.machine ?? "" });
    }
    setShared(WORKTREES_SYNC, { at: Date.now(), cwd: state.cwd, machine: state.machine ?? null, refresh: true });
    closeOverlay(props().overlay);
  });
}

async function closeWorktreeSpace(openSpace, cx) {
  if (!openSpace?.id) return;
  const tabs = new Set((openSpace.tabs ?? []).map((t) => t.id));
  const targetTerms = new Set(
    panes()
      .filter((p) => p.terminal && tabs.has(p.tab))
      .map((p) => p.terminal),
  );
  run("space.close", { id: openSpace.id, confirmed: true });
  const deadline = Date.now() + 6000;
  while (targetTerms.size > 0 && Date.now() < deadline) {
    const stillLive = terminals().some((t) => t.state === "live" && targetTerms.has(t.address));
    if (!stillLive) break;
    await cx.sleep(50);
  }
}

function startRemoveCheck(item, state, cx) {
  if (state.busy || state.checkingPath) return;
  state.creating = false;
  state.error = "";
  state.checkingPath = item.path;
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await checkWorktreeDirty(item.path, state.machine);
    if (state.closed) return;
    state.checkingPath = null;
    if (!res.ok) {
      state.error = res.error;
      cx.notify();
      return;
    }
    state.confirm = { path: item.path, dirty: res.dirty };
    cx.notify();
  });
}

function confirmRemove(item, openSpace, force, state, cx) {
  if (state.busy || !state.repo) return;
  state.confirm = null;
  state.removingPath = item.path;
  state.busy = true;
  state.error = "";
  cx.notify();
  cx.spawn(async (cx) => {
    await closeWorktreeSpace(openSpace, cx);
    const res = await removeWorktree({ repo: state.repo, path: item.path, force, machine: state.machine });
    if (state.closed) return;
    state.busy = false;
    state.removingPath = null;
    if (!res.ok) {
      state.error = res.error;
      cx.notify();
      return;
    }
    notify({ title: "Removed worktree", body: item.branch ?? item.path, level: "info", timeout: 2500 });
    state.active = state.active.filter((w) => !pathsEqual(w.path, item.path));
    setShared(WORKTREES_SYNC, { at: Date.now(), cwd: state.cwd, machine: state.machine ?? null, refresh: true });
    runLoad(state, cx, { broadcast: true, enrich: true });
  });
}

function runPrune(state, cx) {
  if (state.busy || !state.repo) return;
  state.busy = true;
  state.error = "";
  cx.notify();
  cx.spawn(async (cx) => {
    const res = await pruneWorktrees({ repo: state.repo, machine: state.machine });
    if (state.closed) return;
    state.busy = false;
    if (!res.ok) {
      state.error = res.error;
      cx.notify();
      return;
    }
    notify({ title: "Pruned worktrees", body: state.repo.name, level: "info", timeout: 2000 });
    state.prunable = [];
    setShared(WORKTREES_SYNC, { at: Date.now(), cwd: state.cwd, machine: state.machine ?? null, refresh: true });
    runLoad(state, cx, { broadcast: true, enrich: true });
  });
}

function cleanMerged(items, spaceByPath, state, cx) {
  if (state.busy || !state.repo || !items.length) return;
  state.confirmCleanMerged = false;
  state.busy = true;
  state.error = "";
  cx.notify();
  cx.spawn(async (cx) => {
    let removed = 0;
    const removedPaths = new Set();
    let lastError = "";
    for (const item of items) {
      await closeWorktreeSpace(spaceByPath.get(item.path), cx);
      const res = await removeWorktree({ repo: state.repo, path: item.path, force: false, machine: state.machine });
      if (res.ok) {
        removed += 1;
        removedPaths.add(item.path);
      } else {
        lastError = res.error;
      }
    }
    if (state.closed) return;
    state.busy = false;
    if (removed > 0) {
      const unit = removed === 1 ? "worktree" : "worktrees";
      notify({ title: `Cleaned ${removed} merged ${unit}`, body: state.repo.name, level: "info", timeout: 2500 });
      state.active = state.active.filter((w) => !removedPaths.has(w.path));
      setShared(WORKTREES_SYNC, { at: Date.now(), cwd: state.cwd, machine: state.machine ?? null, refresh: true });
    }
    if (lastError) state.error = lastError;
    runLoad(state, cx, { broadcast: true, enrich: true });
  });
}

const POPUP_ACTIONS = {
  openCreateBar,
  closeCreateBar,
  submitCreate,
  startRemoveCheck,
  confirmRemove,
  runPrune,
  cleanMerged,
  refresh: (state, cx) => runLoad(state, cx, { broadcast: true, enrich: true }),
};

function applyWorktreeSync(state, sync, cwd, machine) {
  if (!sync?.at || sync.at <= (state.seenSync ?? 0)) return false;
  if ((sync.machine ?? null) !== machine) return false;
  state.seenSync = sync.at;
  if (sync.refresh) return true;
  if (sync.cwd !== cwd) return false;
  state.repo = sync.repo ?? state.repo;
  state.active = Array.isArray(sync.active) ? sync.active : state.active;
  state.prunable = Array.isArray(sync.prunable) ? sync.prunable : state.prunable;
  return false;
}

function reconcileContext(state, cwd, machine, cx) {
  const contextChanged = state.cwd !== cwd || state.machine !== machine;
  if (contextChanged) {
    state.cwd = cwd;
    state.machine = machine;
    if (!cwd) {
      state.repo = null;
      state.active = [];
      state.prunable = [];
    }
  }
  const needsRefresh = applyWorktreeSync(state, shared(WORKTREES_SYNC), cwd, machine);
  if ((contextChanged || needsRefresh) && cwd && cx && !checking()) {
    cx.spawn(async (cx) => {
      await null;
      if (!state.closed) runLoad(state, cx);
    });
  }
}

export const worktreesWidget = {
  id: "worktrees",
  name: "Worktrees",

  init(state, cx) {
    state.cwd = null;
    state.machine = null;
    state.repo = null;
    state.active = [];
    state.prunable = [];
    state.loading = false;
    state.pendingOpts = null;
    state.closed = false;
    state.pollTimer = null;
    state.seenSync = shared(WORKTREES_SYNC)?.at ?? 0;
    if (checking()) return;
    schedulePoll(state, cx);
  },

  close(state) {
    state.closed = true;
    state.pollTimer?.cancel();
    state.pollTimer = null;
  },

  read({ focus, state, host, cx }) {
    const cwd = focus.cwd ?? null;
    const machine = focus.machine ?? null;
    reconcileContext(state, cwd, machine, cx);
    const chip = formatWorktreesChip({
      repo: state.repo,
      active: state.active,
      prunable: state.prunable,
      currentPath: cwd ?? "",
    });
    if (!chip) return null;
    return {
      icon: WORKTREE_ICON,
      text: chip.text,
      active: chip.active,
      tone: chip.tone,
      tip: chip.tip,
      onClick: () => {
        const mergedCount = findCleanableMergedWorktrees(state.active, cwd ?? "").length;
        host.openWidgetPopup("worktrees", POPUP_WIDTH, popupHeight(state.active.length, state.prunable.length, mergedCount), {
          cwd,
          machine,
          repo: state.repo,
          active: state.active,
          prunable: state.prunable,
        });
      },
    };
  },

  initPopup(state, p, cx) {
    state.cwd = p.cwd ?? null;
    state.machine = p.machine ?? null;
    state.repo = p.repo ?? null;
    state.active = Array.isArray(p.active) ? p.active : [];
    state.prunable = Array.isArray(p.prunable) ? p.prunable : [];
    state.loading = false;
    state.pendingOpts = null;
    state.busy = false;
    state.creating = false;
    state.createText = "";
    state.createTarget = "split";
    state.input = null;
    state.inputFocused = false;
    state.checkingPath = null;
    state.removingPath = null;
    state.confirm = null;
    state.confirmCleanMerged = false;
    state.cursor = -1;
    state.error = "";
    state.closed = false;
    state.focus = cx.focus_handle();
    state.focus.focus();
    if (!checking() && state.cwd) runLoad(state, cx, { broadcast: true, enrich: true });
  },

  closePopup(state) {
    state.closed = true;
  },

  renderPopup(state) {
    return renderWorktreesPopup(state, POPUP_ACTIONS);
  },
};
