// The picker and input dialogs of the Git operations (docs/REQUIREMENTS.md §4.11 section 6), drawn
// after Herdr's own `picker` and `prompt`, and the branch, stash and undo operations they lead to.
// A dialog is a copy of this mod; its choice goes back to the sidebar copy (git-menus.js gitAction).
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState } from "gpui-base";
import { theme, setShared, openOverlay, closeOverlay, props, notify } from "herdr";
import { branchNameCheck, stashArgs, parseStashList, STASH_FORMAT, classifyGitError, checkoutCommitArgs } from "../git/ops.js";
import { readLog } from "../git/reads.js";
import { codeFont } from "./ui.js";

// Herdr's picker and prompt: 18 padding, 15 title, 36 inputs with radius 9, 32 rows with radius 7.
const DIALOG = { width: 440, pad: 18, gap: 12, title: 22, input: 36, row: 32, group: 24, list: 320, label: 18, hint: 18, button: 32 };
const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;

// Relative time for a picker row, from seconds.
function ago(seconds, now = Date.now() / 1000) {
  const s = Math.max(0, now - seconds);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  return `${Math.floor(s / 86400)} days ago`;
}

// The rows a picker shows for its query. Commands lead while the query is empty and go last after
// typing; a checkout query that names no branch offers to create it first (VS Code).
export function pickerRows(pick, query) {
  const q = query.trim().toLowerCase();
  const items = pick.items.filter((i) => !q || i.label.toLowerCase().includes(q));
  const commands = items.filter((i) => i.command);
  const refs = items.filter((i) => !i.command);
  if (!q) return [...commands, ...refs];
  const exact = pick.items.some((i) => !i.command && i.label.toLowerCase() === q);
  const typed = pick.kind === "checkout" && !exact ? [{ id: `create:${query.trim()}`, label: `Create new branch "${query.trim()}"`, command: true }] : [];
  return [...typed, ...refs, ...commands];
}

function pickerHeight(rows) {
  const groups = new Set(rows.map((r) => r.group).filter(Boolean)).size;
  const list = Math.min(DIALOG.list, rows.length * (DIALOG.row + 2) + groups * DIALOG.group) || DIALOG.row;
  return DIALOG.pad * 2 + DIALOG.title + DIALOG.gap * 2 + DIALOG.input + list;
}

export const gitPickerMethods = {
  // ── Opening the dialogs (sidebar copy) ─────────────────────────────────────

  openPicker(pick) {
    openOverlay({
      mod: "awsome-changes",
      kind: "dialog",
      frame: "none",
      width: DIALOG.width,
      height: pickerHeight(pickerRows(pick, "")),
      props: { pick: { ...pick, context: this.context } },
    });
  },

  // Local and remote branches, newest first within each group.
  async readBranches(root, on) {
    const out = await this.git(
      ["for-each-ref", "--sort=-committerdate", "--format=%(refname)%00%(objectname:short)%00%(committerdate:unix)%00%(HEAD)", "refs/heads", "refs/remotes"],
      root,
      on,
    );
    if (out.code !== 0) return [];
    return out.stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [ref, hash, at, head] = line.split("\0");
        const remote = ref.startsWith("refs/remotes/");
        const label = ref.replace(/^refs\/(heads|remotes)\//, "");
        return { id: ref, label, detail: `${hash} · ${ago(Number(at))}`, group: remote ? "Remote branches" : "Branches", current: head === "*", remote };
      })
      .filter((b) => !(b.remote && b.label.endsWith("/HEAD")));
  },

  openCheckoutPicker(cx) {
    const { root, on } = this;
    cx.spawn(async () => {
      const branches = await this.readBranches(root, on);
      this.localBranches = branches.filter((b) => !b.remote).map((b) => b.label);
      this.openPicker({
        kind: "checkout",
        title: "Checkout to",
        placeholder: "Select a branch to checkout",
        items: [
          { id: "create", label: "Create new branch…", command: true },
          { id: "create-from", label: "Create new branch from…", command: true },
          ...branches,
        ],
      });
    });
  },

  openRefPicker(cx) {
    const { root, on } = this;
    cx.spawn(async () => {
      const branches = await this.readBranches(root, on);
      this.localBranches = branches.filter((b) => !b.remote).map((b) => b.label);
      this.openPicker({
        kind: "from",
        title: "Create branch from",
        placeholder: "Select a ref to branch from",
        items: [{ id: "HEAD", label: "HEAD", detail: "The current commit" }, ...branches],
      });
    });
  },

  openRemotePicker() {
    this.openPicker({ kind: "remote", title: "Publish to", placeholder: "Pick a remote", items: (this.remotes ?? []).map((r) => ({ id: r, label: r })) });
  },

  openMergePicker(cx) {
    const { root, on } = this;
    cx.spawn(async () => {
      const branches = (await this.readBranches(root, on)).filter((b) => !b.current);
      this.openPicker({
        kind: "merge",
        title: "Merge branch",
        placeholder: "Select a branch to merge",
        items: branches,
        empty: "No other branches to merge.",
      });
    });
  },

  openRebasePicker(cx) {
    const { root, on } = this;
    cx.spawn(async () => {
      const branches = (await this.readBranches(root, on)).filter((b) => !b.current);
      this.openPicker({
        kind: "rebase",
        title: "Rebase branch",
        placeholder: "Select a branch to rebase onto",
        items: branches,
        empty: "No other branches to rebase onto.",
      });
    });
  },

  openDeleteBranchPicker(cx) {
    const { root, on } = this;
    cx.spawn(async () => {
      const branches = (await this.readBranches(root, on)).filter((b) => !b.remote && !b.current);
      this.openPicker({
        kind: "delete-branch",
        title: "Delete branch",
        placeholder: "Select a local branch to delete",
        items: branches,
        empty: "No other local branches to delete.",
      });
    });
  },

  openStashPicker(kind, cx) {
    const { root, on } = this;
    const words = { apply: ["Apply stash", "apply"], pop: ["Pop stash", "pop"], drop: ["Drop stash", "drop"], view: ["View stash", "view"] }[kind];
    cx.spawn(async () => {
      const out = await this.git(["stash", "list", "-z", `--format=${STASH_FORMAT}`], root, on);
      const stashes = out.code === 0 ? parseStashList(out.stdout) : [];
      const items = stashes.map((s) => ({ id: s.ref, label: `#${s.index}  ${s.message}`, detail: ago(s.at), plain: true }));
      this.openPicker({ kind, title: words[0], placeholder: `Pick a stash to ${words[1]}`, items, empty: "This repository has no stashes." });
    });
  },

  openInput(input) {
    const height = DIALOG.pad * 2 + DIALOG.title + DIALOG.gap * 2 + DIALOG.label + DIALOG.input + DIALOG.hint + DIALOG.button + 8;
    openOverlay({ mod: "awsome-changes", kind: "dialog", frame: "none", width: DIALOG.width, height, props: { input: { ...input, context: this.context } } });
  },

  openBranchInput(base, value, cx) {
    const { root, on } = this;
    cx.spawn(async () => {
      if (!this.localBranches) this.localBranches = (await this.readBranches(root, on)).filter((b) => !b.remote).map((b) => b.label);
      this.openInput({
        kind: "branch",
        title: "Create branch",
        label: "Branch name",
        button: "Create branch",
        value,
        existing: this.localBranches,
        extra: { base },
      });
    });
  },

  openRenameBranchInput(cx) {
    const current = this.branchInfo?.branch;
    if (!current || this.branchInfo?.detached) return;
    const { root, on } = this;
    cx.spawn(async () => {
      if (!this.localBranches) this.localBranches = (await this.readBranches(root, on)).filter((b) => !b.remote).map((b) => b.label);
      this.openInput({
        kind: "rename-branch",
        title: "Rename branch",
        label: "New branch name",
        button: "Rename branch",
        value: current,
        current,
        existing: this.localBranches,
        extra: { oldName: current },
      });
    });
  },

  openStashInput({ untracked = false, staged = false } = {}, cx) {
    const hasFiles = staged ? (this.allFiles ?? []).some((f) => f.staged) : (this.allFiles ?? []).length > 0;
    if (!hasFiles) {
      notify({ title: staged ? "No staged changes to stash." : "There are no changes to stash.", level: "info", timeout: 3000 });
      return;
    }
    let title = "Stash";
    if (staged) title = "Stash staged";
    else if (untracked) title = "Stash (include untracked)";
    this.openInput({
      kind: "stash",
      title,
      label: "Message (optional)",
      button: "Stash",
      value: "",
      extra: { untracked, staged },
    });
    cx.notify();
  },

  // ── Choices coming back (sidebar copy) ─────────────────────────────────────

  picked(value, extra, cx) {
    const label = extra?.label ?? value;
    const handlers = {
      checkout: () => this.pickedBranch(value, cx),
      from: () => this.openBranchInput(value, "", cx),
      remote: () => this.publishNow(value, cx),
      merge: () => this.mergeBranch(label, cx),
      rebase: () => this.rebaseBranch(label, cx),
      "delete-branch": () =>
        this.openAsk({
          reply: "git:delete-branch-confirmed",
          paths: [label],
          text: { title: `Delete branch "${label}"?`, action: "Delete branch", danger: true },
        }),
      apply: () => this.stashApply(false, value, cx),
      pop: () => this.stashApply(true, value, cx),
      view: () => this.viewStash(value, cx),
      drop: () => this.askDropStash(value, label),
    };
    return handlers[extra?.kind]?.();
  },

  askDropStash(ref, label = ref) {
    const titleNum = label.startsWith("#") ? label.split("  ")[0] : ref.replace(/^stash@\{(\d+)\}$/, "#$1");
    const desc = label.includes("  ") ? label.split("  ").slice(1).join("  ") : label;
    this.openAsk({
      reply: "git:drop-confirmed",
      paths: [ref],
      text: { title: `Drop stash ${titleNum}?`, names: [desc || ref], action: "Drop stash", danger: true },
    });
  },

  // A row of the checkout picker: a command, a typed new name, a remote branch or a local one.
  pickedBranch(value, cx) {
    if (value === "create") return this.openBranchInput(null, "", cx);
    if (value === "create-from") return this.openRefPicker(cx);
    if (value.startsWith("create:")) {
      const typed = value.slice("create:".length);
      const check = branchNameCheck(typed, this.localBranches ?? []);
      if (check.error || check.note) return this.openBranchInput(null, typed, cx);
      return this.switchTo({ name: check.name, create: true, base: null }, cx);
    }
    if (value.startsWith("refs/remotes/")) {
      const remote = value.slice("refs/remotes/".length);
      const name = remote.slice(remote.indexOf("/") + 1);
      if ((this.localBranches ?? []).includes(name)) return this.switchTo({ name }, cx);
      return this.switchTo({ name, track: remote }, cx);
    }
    return this.switchTo({ name: value.replace(/^refs\/heads\//, "") }, cx);
  },

  inputDone(value, extra, cx) {
    if (extra?.kind === "branch") return this.switchTo({ name: branchNameCheck(value, []).name, create: true, base: extra.base }, cx);
    if (extra?.kind === "rename-branch") return this.renameBranch(extra.oldName, branchNameCheck(value, []).name, cx);
    if (extra?.kind === "stash") return this.stashPush({ untracked: extra.untracked, staged: extra.staged }, value, cx);
    return undefined;
  },

  // ── The operations ─────────────────────────────────────────────────────────

  // A local Git write; throws the classified failure (ops.js), as remoteRun does for the network.
  async localRun(op, args, root, on, options = {}) {
    const result = await this.git(args, root, on, options);
    if (result.code === 0) return result;
    throw { ...classifyGitError(op, result), retry: args };
  },

  switchArgs(target) {
    if (target.detach) return checkoutCommitArgs(target.ref);
    if (target.track) return ["switch", "-c", target.name, "--track", target.track];
    if (target.create) return ["switch", "-c", target.name, ...(target.base && target.base !== "HEAD" ? [target.base] : [])];
    return ["switch", target.name];
  },

  // Local changes in the way: VS Code's three choices instead of an error.
  switchTo(target, cx) {
    this.gitOperation(
      "checkout",
      async (root, on) => {
        try {
          await this.localRun("Checkout", this.switchArgs(target), root, on);
          this.localBranches = null;
          if (target.detach) notify({ title: `Checked out ${target.name} (detached)`, level: "info", timeout: 3000 });
        } catch (failure) {
          if (failure?.kind !== "dirty") throw failure;
          this.openAsk({
            reply: "git:checkout-migrate",
            paths: [JSON.stringify(target)],
            text: {
              title: "Your changes are in the way",
              action: "Migrate changes",
              danger: false,
              other: { label: "Force checkout", danger: true, reply: "git:checkout-force" },
            },
            extra: { label: "Stash & checkout", reply: "git:checkout-stash" },
          });
        }
      },
      cx,
    );
  },

  checkoutDirty(id, paths, cx) {
    const target = JSON.parse(paths?.[0] ?? "null");
    if (!target) return;
    const name = target.name;
    this.gitOperation(
      "checkout",
      async (root, on) => {
        if (id === "checkout-force") {
          await this.localRun("Checkout", [...this.switchArgs(target), "--discard-changes"], root, on);
          return;
        }
        await this.localRun("Stash", ["stash", "push", "-u", "-m", `Before checkout to ${name}`], root, on);
        await this.localRun("Checkout", this.switchArgs(target), root, on);
        if (id === "checkout-migrate") await this.localRun("Stash", ["stash", "pop"], root, on);
      },
      cx,
    );
  },

  stashPush({ untracked = false, staged = false }, message, cx) {
    this.gitOperation("stash", (root, on) => this.localRun("Stash", stashArgs({ includeUntracked: untracked, staged, message }), root, on), cx);
  },

  stashApply(pop, ref, cx) {
    this.gitOperation(
      "stash",
      async (root, on) => {
        await this.localRun("Stash", ["stash", pop ? "pop" : "apply", ref], root, on);
        if (this.selectedCommit?.stashRef === ref) {
          this.closeCommit(cx);
          this.setTab("changes", cx);
        }
      },
      cx,
    );
  },

  stashDrop(paths, cx) {
    const ref = paths?.[0];
    if (!ref) return;
    this.gitOperation(
      "stash",
      async (root, on) => {
        await this.localRun("Stash", ["stash", "drop", ref], root, on);
        if (this.selectedCommit?.stashRef === ref) {
          this.closeCommit(cx);
          this.setTab("changes", cx);
        }
      },
      cx,
    );
  },

  // The stash in History's details block (§4.6a): a stash is a commit, so its files and diffs show there.
  viewStash(ref, cx) {
    const { root, on } = this;
    cx.spawn(async (cx) => {
      try {
        const [commit] = await readLog((args) => this.git(args, root, on), 1, 0, [ref]);
        if (!commit) return;
        if (this.tab !== "commit") this.selectedCommit = null;
        this.setTab("commit", cx);
        this.openCommit({ ...commit, stashRef: ref, subject: `Stash ${ref.replace(/^stash@\{(\d+)\}$/, "#$1")} · ${commit.subject}` }, cx);
      } catch (error) {
        this.note = `View stash failed: ${error.message}`;
      }
      cx.notify();
    });
  },

  // ── Undo Last Commit (section 4) ───────────────────────────────────────────

  askUndo(cx) {
    const { root, on } = this;
    cx.spawn(async () => {
      const parents = await this.git(["log", "-1", "--format=%P"], root, on);
      const merge = parents.code === 0 && parents.stdout.trim().split(" ").filter(Boolean).length > 1;
      if (!merge) return this.gitAction("git:undo-confirmed", {}, cx);
      this.openAsk({ reply: "git:undo-confirmed", text: { title: "Undo the merge commit?", action: "Undo merge commit", danger: true } });
      return undefined;
    });
  },

  undoLastCommit(cx) {
    this.gitOperation(
      "undo",
      async (root, on) => {
        const last = await this.localRun("Undo", ["log", "-1", "--format=%h%x00%P%x00%B"], root, on);
        const [short, parents, ...body] = last.stdout.split("\0");
        if (parents.trim()) await this.localRun("Undo", ["reset", "--soft", "HEAD~"], root, on);
        else {
          // The first commit: no parent to go back to, so its files become untracked (VS Code).
          await this.localRun("Undo", ["update-ref", "-d", "HEAD"], root, on);
          await this.localRun("Undo", ["rm", "-r", "--cached", "--quiet", "."], root, on);
        }
        this.putMessage(body.join("\0").trimEnd());
        notify({ title: `Undid commit ${short}`, level: "info", timeout: 3000 });
      },
      cx,
    );
  },

  // Fills the commit box; text typed there before can come back with Ctrl+Z (sections 4 and 7).
  putMessage(text) {
    if (!this.input) return;
    this.replaced = this.message.trim() ? this.message : null;
    this.putting = true;
    this.message = text;
    this.input.set_value(text);
    this.putting = false;
    this.saveDraft();
  },

  saveDraft() {
    if (this.mode !== "sidebar") return;
    if (this.message) localStorage.setItem("draft", this.message);
    else localStorage.removeItem("draft");
  },

  restoreReplaced(cx) {
    if (this.replaced === null || this.replaced === undefined) return false;
    const back = this.replaced;
    this.replaced = null;
    this.putting = true;
    this.message = back;
    this.input.set_value(back);
    this.putting = false;
    this.saveDraft();
    cx.notify();
    return true;
  },

  // ── The dialog copies ──────────────────────────────────────────────────────

  initPickCopy(p) {
    this.pick = p;
    this.pickAt = 0;
    this.query = "";
    this.search = InputState.new({ placeholder: p.placeholder });
    this.search.on("change", (_e, cx) => {
      this.query = this.search.value();
      this.pickAt = 0;
      cx.notify();
    });
    this.search.on("submit", (_e, cx) => this.choose(pickerRows(this.pick, this.query)[this.pickAt], cx));
    this.search.focus();
  },

  choose(row, _cx) {
    if (!row) return;
    closeOverlay(props().overlay);
    setShared("awsome-changes.row-action", {
      action: "git:pick",
      value: row.id,
      extra: { kind: this.pick.kind, label: row.label },
      context: this.pick.context,
      at: Date.now(),
    });
  },

  renderPicker() {
    const t = theme();
    const rows = pickerRows(this.pick, this.query);
    const close = () => closeOverlay(props().overlay);
    const list = [];
    let group = null;
    rows.forEach((row, i) => {
      if (row.group && row.group !== group) {
        group = row.group;
        list.push(div().h(DIALOG.group).flex_none().px(10).flex().items_center().text_size(11).text_color(t.muted).child(group));
      }
      list.push(
        h_flex()
          .id(`pick-${i}`)
          .h(DIALOG.row)
          .flex_none()
          .px(10)
          .gap(8)
          .items_center()
          .rounded(7)
          .cursor_pointer()
          .when(i === this.pickAt, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.choose(row, cx))
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .gap(8)
              .items_center()
              .text_size(12.8)
              .when(!row.command && !row.plain, (el) => el.font_family(codeFont()))
              .when(Boolean(row.command), (el) => el.child(svg(UI("plus")).size(14).flex_none().text_color(t.muted)))
              .child(div().truncate().child(row.label))
              .when(Boolean(row.current), (el) => el.child(svg(UI("check")).size(14).flex_none().text_color(t.accent))),
          )
          .when(Boolean(row.detail), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(row.detail))),
      );
    });
    return v_flex()
      .id("changes-picker")
      .size_full()
      .p(DIALOG.pad)
      .gap(DIALOG.gap)
      .rounded(8)
      .bg(t.popover)
      .text_size(13)
      .text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key === "escape") close();
        else if (e.key === "down") this.pickAt = Math.min(rows.length - 1, this.pickAt + 1);
        else if (e.key === "up") this.pickAt = Math.max(0, this.pickAt - 1);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(this.dialogTitle(t, this.pick.title, close))
      .child(
        h_flex()
          .h(DIALOG.input)
          .flex_none()
          .px(10)
          .gap(8)
          .items_center()
          .rounded(9)
          .border_1()
          .border_color(t.accent)
          .bg(t.background)
          .child(svg(UI("magnifying-glass")).size(14).flex_none().text_color(t.dim))
          .child(Input.new(this.search).flex_1().h_full().text_size(12.8).text_color(t.foreground)),
      )
      .child(
        rows.length
          ? v_flex().id("pick-list").flex_1().min_h(0).gap(2).overflow_y_scroll().children(list)
          : div()
              .px(10)
              .text_size(12.8)
              .text_color(t.muted)
              .child(this.pick.empty ?? "No matches"),
      );
  },

  dialogTitle(t, title, close) {
    return h_flex()
      .h(DIALOG.title)
      .flex_none()
      .items_center()
      .child(div().flex_1().text_size(15).font_semibold().child(title))
      .child(
        div()
          .id("dialog-esc")
          .px(6)
          .py(2)
          .rounded(5)
          .text_size(11)
          .text_color(t.dim)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => close())
          .child("Esc"),
      );
  },

  initInputCopy(p) {
    this.inputDlg = p;
    this.inputText = p.value ?? "";
    this.field = InputState.new({ value: this.inputText });
    this.field.on("change", (_e, cx) => {
      this.inputText = this.field.value();
      cx.notify();
    });
    this.field.on("submit", (_e, cx) => this.submitInput(cx));
    this.field.focus();
  },

  inputCheck() {
    if (this.inputDlg.kind !== "branch" && this.inputDlg.kind !== "rename-branch") return { error: null, note: null, ok: true };
    const check = branchNameCheck(this.inputText, this.inputDlg.existing ?? [], { current: this.inputDlg.current ?? null });
    return { ...check, ok: !check.error && check.name !== "" };
  },

  submitInput() {
    if (!this.inputCheck().ok) return;
    closeOverlay(props().overlay);
    setShared("awsome-changes.row-action", {
      action: "git:input",
      value: this.inputText,
      extra: { kind: this.inputDlg.kind, ...this.inputDlg.extra },
      context: this.inputDlg.context,
      at: Date.now(),
    });
  },

  renderInputDialog() {
    const t = theme();
    const d = this.inputDlg;
    const check = this.inputCheck();
    const close = () => closeOverlay(props().overlay);
    const button = (id, label, enabled, onClick) =>
      h_flex()
        .id(id)
        .h(DIALOG.button)
        .px(14)
        .items_center()
        .rounded(8)
        .border_1()
        .border_color(t.input)
        .bg(t.raised)
        .text_size(12)
        .text_color(enabled ? t.foreground : t.dim)
        .when(enabled, (el) =>
          el
            .cursor_pointer()
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => onClick(cx)),
        )
        .child(label);
    return v_flex()
      .id("changes-input")
      .size_full()
      .p(DIALOG.pad)
      .gap(DIALOG.gap)
      .rounded(8)
      .bg(t.popover)
      .text_size(13)
      .text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        close();
        cx.stop_propagation();
      })
      .child(this.dialogTitle(t, d.title, close))
      .child(
        v_flex()
          .gap(7)
          .child(div().text_size(11.5).text_color(t.muted).child(d.label))
          .child(
            Input.new(this.field)
              .h(DIALOG.input)
              .px(10)
              .rounded(9)
              .border_1()
              .border_color(t.accent)
              .bg(t.background)
              .text_size(12.8)
              .font_family(d.kind === "branch" || d.kind === "rename-branch" ? codeFont() : undefined)
              .text_color(t.foreground),
          )
          .child(
            div()
              .h(DIALOG.hint)
              .text_size(11.5)
              .text_color(check.error ? t.ansi1 : t.muted)
              .child(check.error ?? check.note ?? ""),
          ),
      )
      .child(
        h_flex()
          .gap(8)
          .child(div().flex_1())
          .child(button("input-cancel", "Cancel", true, close))
          .child(button("input-ok", d.button, check.ok, (cx) => this.submitInput(cx))),
      );
  },
};
