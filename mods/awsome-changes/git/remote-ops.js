// Pull, push, fetch, sync and publish (docs/REQUIREMENTS.md §4.11 sections 0, 5, 9), run so Git
// never waits for input, one Git operation at a time; and the automatic fetch.
import { exec, window, notify, run, shared, setShared, readTextFile, writeTextFile, appHome } from "herdr";
import { noPrompt, classifyGitError, publishArgs, pullArgs, fetchArgs, resultToast, syncLabel, syncTooltip } from "./ops.js";
import { editSettings } from "../settings-edit.js";
import { duration } from "../settings.js";

const MINUTE = 60000;
// Herdr's ceiling is 10 minutes; pull and sync may merge, so they get all of it.
const TIMEOUTS = { fetch: 2 * MINUTE, push: 2 * MINUTE, publish: 2 * MINUTE, pull: 10 * MINUTE, sync: 10 * MINUTE };
const TIMEOUT_TEXT = { fetch: "2 minutes", push: "2 minutes", publish: "2 minutes", pull: "10 minutes", sync: "10 minutes" };
// What the commit button says while each runs.
const RUNNING = {
  fetch: "Fetching…",
  pull: "Pulling…",
  push: "Pushing…",
  sync: "Syncing…",
  publish: "Publishing…",
  checkout: "Switching…",
  stash: "Stashing…",
  undo: "Undoing…",
  continue: "Continuing…",
  abort: "Aborting…",
  resolve: "Resolving…",
  merge: "Merging…",
  rebase: "Rebasing…",
  cherryPick: "Cherry-picking…",
  branch: "Updating branch…",
};
// The status bar's registry (§4.9): each mod writes only its own entry.
const STATUS_ITEMS = "awsome-statusline.items";
const STATUS_CLICK = "awsome-statusline.click";
const OP_NAME = { fetch: "Fetch", pull: "Pull", push: "Push", sync: "Sync", publish: "Publish" };

export const remoteOpsMethods = {
  // A remote machine's system isn't known here; Git there is reached as on Linux (as discard does).
  gitPlatform(on) {
    return on ? "linux" : window()?.platform;
  },

  // Whether the user set their own SSH command; then BatchMode is left to them.
  async sshConfigured(root, on) {
    if (this.sshSeen?.root === root && this.sshSeen.on === on) return this.sshSeen.set;
    const result = await this.git(["config", "--get", "core.sshCommand"], root, on);
    const set = result.code === 0 && result.stdout.trim() !== "";
    this.sshSeen = { root, on, set };
    return set;
  },

  // Runs one network command. Resolves with its result; throws the classified failure.
  async remoteRun(kind, args, root, on) {
    const { program, args: full } = noPrompt(this.gitPlatform(on), args, { sshConfigured: await this.sshConfigured(root, on) });
    let result;
    try {
      result = await exec(program, full, { cwd: root, on, timeout: TIMEOUTS[kind] });
    } catch (error) {
      const text = String(error?.message ?? error);
      result = { code: -1, stdout: "", stderr: text, timedOut: /time/i.test(text) };
    }
    if (result.code === 0) return result;
    const failure = classifyGitError(OP_NAME[kind], { ...result, timeoutText: TIMEOUT_TEXT[kind] });
    throw { ...failure, retry: args };
  },

  // The one Git operation running now (§4.11 section 0). `work(root, on)` throws a failure from
  // remoteRun, or an Error.
  gitOperation(kind, work, cx) {
    if (this.busy || !this.root) return;
    const { root, on, context } = this;
    this.busy = true;
    this.operation = kind;
    this.note = null;
    this.noteKind = null;
    this.signIn = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await work(root, on);
        // A remote operation that got through means sign-in works again.
        this.fetchPaused = false;
      } catch (failure) {
        if (this.isCurrent(context)) {
          this.note = failure?.message ?? String(failure);
          this.noteKind = failure?.kind ?? null;
          this.signIn = failure?.signIn ? { args: failure.retry, root, on } : null;
          if (failure?.kind === "conflict") {
            this.tab = "changes";
            localStorage.setItem("tab", "changes");
            if (this.collapsed?.delete("conflict")) localStorage.setItem("collapsed", JSON.stringify([...this.collapsed]));
          }
        }
      } finally {
        this.busy = false;
        this.operation = null;
        this.reload = Date.now();
        setShared("awsome-changes.reload", { root, on: on ?? null, at: this.reload });
        this.refresh(cx, { force: true });
        this.drainAfterGit();
        cx.notify();
      }
    });
  },

  runningLabel() {
    return RUNNING[this.operation] ?? null;
  },

  // How many commits HEAD moved by, for the toasts.
  async headNow(root, on) {
    const head = await this.git(["rev-parse", "--verify", "HEAD"], root, on);
    return head.code === 0 ? head.stdout.trim() : null;
  },

  async countSince(before, root, on) {
    if (!before) return 0;
    const count = await this.git(["rev-list", "--count", `${before}..HEAD`], root, on);
    return count.code === 0 ? Number(count.stdout.trim()) || 0 : 0;
  },

  fetchNow(cx, { prune = false } = {}) {
    this.gitOperation("fetch", (root, on) => this.remoteRun("fetch", fetchArgs({ prune }), root, on), cx);
  },

  pullNow(cx, { rebase = false } = {}) {
    const upstream = this.branchInfo?.upstream;
    this.gitOperation(
      "pull",
      async (root, on) => {
        const before = await this.headNow(root, on);
        await this.remoteRun("pull", pullArgs({ rebase }), root, on);
        notify({ title: resultToast("pull", await this.countSince(before, root, on), upstream), level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  // Push without an upstream is publishing it (VS Code asks first, section 5).
  pushNow(cx) {
    if (!this.branchInfo?.upstream) return this.askPublish(cx);
    const { ahead, upstream } = this.branchInfo;
    this.gitOperation(
      "push",
      async (root, on) => {
        await this.remoteRun("push", ["push"], root, on);
        notify({ title: resultToast("push", ahead, upstream), level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  // Pull, then push only when ahead (VS Code's _sync).
  syncNow(cx) {
    const upstream = this.branchInfo?.upstream;
    if (!upstream) return this.askPublish(cx);
    this.gitOperation(
      "sync",
      async (root, on) => {
        const before = await this.headNow(root, on);
        await this.remoteRun("sync", ["pull"], root, on);
        const pulled = await this.countSince(before, root, on);
        const status = await this.git(["rev-list", "--count", `${upstream}..HEAD`], root, on);
        const ahead = status.code === 0 ? Number(status.stdout.trim()) || 0 : 0;
        if (ahead > 0) await this.remoteRun("sync", ["push"], root, on);
        const parts = [pulled ? resultToast("pull", pulled, upstream) : null, ahead ? resultToast("push", ahead, upstream) : null].filter(Boolean);
        notify({ title: parts.length ? parts.join(" · ") : "Already up to date", level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  publishNow(remote, cx) {
    const branch = this.branchInfo?.branch;
    if (!branch || !remote) return;
    this.gitOperation(
      "publish",
      async (root, on) => {
        await this.remoteRun("publish", publishArgs(remote, branch), root, on);
        notify({ title: `Published ${branch} to ${remote}`, level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  // The remote to publish to: the only one, else the picker (section 6). None: an error in place.
  publishTo(cx) {
    const remotes = this.remotes ?? [];
    if (!remotes.length) {
      this.note = `${OP_NAME.publish} failed: this repository has no remotes.`;
      cx.notify();
      return;
    }
    if (remotes.length === 1) return this.publishNow(remotes[0], cx);
    this.openRemotePicker(cx);
  },

  // ── Confirmations (section 5) ──────────────────────────────────────────────

  askSync(cx) {
    if (!this.branchInfo?.upstream) return this.askPublish(cx);
    if (this.settings.sync?.confirm === false) return this.syncNow(cx);
    const upstream = this.branchInfo.upstream;
    this.openAsk({
      reply: "git:sync-confirmed",
      text: {
        title: `Sync with ${upstream}?`,
        note: `This pulls and pushes commits from and to "${upstream}".`,
        action: "Sync",
        danger: false,
        dontAsk: false,
      },
    });
  },

  askPublish(cx) {
    if (this.settings.push?.confirmPublish === false) return this.publishTo(cx);
    const branch = this.branchInfo?.branch ?? "";
    this.openAsk({
      reply: "git:publish-confirmed",
      text: {
        title: `Publish branch "${branch}"?`,
        note: "The branch has no remote branch.",
        action: "Publish branch",
        danger: false,
        dontAsk: false,
      },
    });
  },

  // A confirmation's yes, handed back by the dialog copy. "Don't ask again" is written after the
  // operation, since writing mod.json reloads this mod (§4.11, Boundary).
  confirmedGit(action, dontAsk, cx) {
    if (action === "git:sync-confirmed") {
      this.syncNow(cx);
      if (dontAsk) this.afterGit(() => this.writeOwnSettings([["sync.confirm", false, true]]), cx);
    }
    if (action === "git:publish-confirmed") {
      this.publishTo(cx);
      if (dontAsk) this.afterGit(() => this.writeOwnSettings([["push.confirmPublish", false, true]]), cx);
    }
  },

  // Runs fn once the running Git operation has finished.
  afterGit(fn) {
    if (!this.busy) {
      fn();
      return;
    }
    this.afterBusy = [...(this.afterBusy ?? []), fn];
  },

  drainAfterGit() {
    const next = this.afterBusy?.shift();
    if (next) next();
  },

  // Changes this mod's own settings in its mod.json, as Awsome Config does: only if nobody changed
  // the file meanwhile, else read again and redo.
  async writeOwnSettings(edits) {
    const path = `${appHome()}/mods/awsome-changes/mod.json`;
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = await readTextFile(path);
      if (raw === null) return;
      try {
        await writeTextFile(path, editSettings(raw, edits), raw);
        return;
      } catch {
        // Changed meanwhile: read it again.
      }
    }
    notify({ title: "Couldn't save the setting", body: "mod.json kept changing. Change it in Awsome Config.", level: "warning", timeout: 4000 });
  },

  // ── Sign-in in a terminal (section 9) ──────────────────────────────────────

  runInTerminal() {
    const retry = this.signIn;
    if (!retry) return;
    this.signIn = null;
    this.note = null;
    run("terminal.open", { argv: ["git", ...retry.args], folder: retry.root, place: "down", name: `git ${retry.args[0]}` });
  },

  dismissNote(cx) {
    this.note = null;
    this.noteKind = null;
    this.signIn = null;
    cx.notify();
  },

  // ── Automatic fetch (section 5) ────────────────────────────────────────────

  // Called from the poll's tick (main.js pollIfDue), only in the sidebar copy, only while the window
  // is active. Silent: no busy state, no toast; a sign-in failure pauses it until a manual remote
  // operation succeeds.
  autoFetchIfDue(cx) {
    const auto = this.settings.fetch;
    if (this.mode !== "sidebar" || !auto || auto.auto === false || this.fetchPaused || this.busy || this.autoFetching) return;
    if (!this.root || !this.branchInfo?.upstream) return;
    const now = Date.now();
    const every = Math.max(MINUTE, duration(auto.period, 3 * MINUTE));
    if (now < (this.fetchAt ?? 0)) return;
    this.fetchAt = now + every;
    const { root, on } = this;
    this.autoFetching = true;
    cx.spawn(async (cx) => {
      try {
        await this.remoteRun("fetch", ["fetch"], root, on);
      } catch (failure) {
        if (failure?.signIn) this.fetchPaused = true;
      } finally {
        this.autoFetching = false;
        this.refresh(cx, { force: true });
        cx.notify();
      }
    });
  },

  // ── The status bar (section 3) ─────────────────────────────────────────────

  // This copy's items on the bar: the sync item, or nothing outside a repository.
  statusItems() {
    const b = this.branchInfo;
    if (!this.root || !b?.branch) return [];
    const icon = (name) => `mods/awsome-icons/ui/${name}.svg`;
    if (this.operation === "sync" || this.operation === "push" || this.operation === "pull" || this.operation === "fetch" || this.operation === "publish")
      return [{ id: "sync", name: "Sync", order: 25, icon: icon("arrows-clockwise"), text: "", tip: "Synchronizing changes…" }];
    if (!b.upstream)
      return (this.remotes ?? []).length ? [{ id: "sync", name: "Sync", order: 25, icon: icon("cloud-arrow-up"), text: "", tip: "Publish branch" }] : [];
    const paused = this.fetchPaused ? " !" : "";
    const tip = syncTooltip(b) + (this.fetchPaused ? ". Automatic fetch paused: sign-in needed" : "");
    return [{ id: "sync", name: "Sync", order: 25, icon: icon("arrows-down-up"), text: `${syncLabel(b.behind, b.ahead)}${paused}`.trim(), tip }];
  },

  // Runs in render (sidebar copy): only compares; writing and acting wait for after the frame.
  followStatusBar(cx) {
    if (this.mode !== "sidebar") return;
    const items = JSON.stringify(this.statusItems());
    if (items !== this.statusWritten) {
      this.statusWritten = items;
      this.later(cx, () => setShared(STATUS_ITEMS, { ...shared(STATUS_ITEMS), "awsome-changes": JSON.parse(items) }), "statusPending");
    }
    const clicked = shared(STATUS_CLICK);
    if (clicked?.item === "awsome-changes.sync" && clicked.at > (this.statusClickAt ?? this.startedAt ?? 0)) {
      this.statusClickAt = clicked.at;
      this.later(cx, (cx) => (this.branchInfo?.upstream ? this.askSync(cx) : this.askPublish(cx)), "statusClickPending");
    }
    const asked = shared("awsome-changes.requests")?.["awsome-statusline"];
    if (asked?.kind === "checkout" && asked.n > (this.checkoutAskedAt ?? this.startedAt ?? 0)) {
      this.checkoutAskedAt = asked.n;
      this.later(cx, (cx) => this.openCheckoutPicker(cx), "checkoutAskPending");
    }
  },
};
