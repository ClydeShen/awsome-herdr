// The commit box's AI parts and smart commit (docs/REQUIREMENTS.md §4.11 sections 4, 7, 8): a
// commit message written by an agent's command line, the instruction popover, and committing with
// nothing staged (VS Code's smart commit).
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, TextareaState, Select, Popup } from "gpui-base";
import { exec, knownAgents, readTextFile, pickFiles, run, theme, openOverlay, closeOverlay, props, setShared } from "herdr";
import { AGENT_COMMANDS, pickAgent, truncateDiff, messagePrompt, cleanMessage, fallbackMessage, diffLimit } from "../git/ops.js";
import { duration } from "../settings.js";
import { PaneButton, TextBox, codeFont } from "./ui.js";

const UI = (name) => `mods/awsome-icons/ui/${name}.svg`;
const NO_DIFF = ["--no-color", "--no-ext-diff", "--no-textconv"];

// Why the agent's command didn't answer, in the words of the hint line.
function agentFailure(agent, why, seconds) {
  if (/time/i.test(why)) return `${agent.name} took longer than ${seconds}s.`;
  if (/not found|no such|cannot find|ENOENT/i.test(why)) return `${agent.argv[0]} not found.`;
  return `${agent.name} failed: ${why}.`;
}

export const commitGenerateMethods = {
  // ── Smart commit (section 4) ───────────────────────────────────────────────

  // Whether Commit may stage everything itself: nothing staged, something to stage, not "never".
  smartCommit() {
    return (
      this.commitMode !== "amend" &&
      !this.stagedCount &&
      (this.allFiles ?? []).some((f) => f.unstaged && !f.conflict) &&
      this.settings.commit?.stageAll !== "never"
    );
  },

  // Commit with nothing staged: ask first (or not, with "always"), then stage all and commit.
  commitOrAsk(cx, after = null) {
    if (!this.smartCommit()) return this.commit(cx, after);
    if (this.settings.commit?.stageAll === "always") return this.commit(cx, after, { stageAll: true });
    this.pendingAfter = after;
    this.openAsk({
      reply: "git:stage-all",
      text: {
        title: "Stage all changes and commit?",
        note: "There are no staged changes.",
        action: "Stage all & commit",
        danger: false,
        other: { label: "Always", reply: "git:stage-all-always" },
      },
    });
    return undefined;
  },

  stageAllAnswered(always, cx) {
    this.commit(cx, this.pendingAfter ?? null, { stageAll: true });
    this.pendingAfter = null;
    // Written after the commit: writing mod.json reloads this mod (§4.11, Boundary).
    if (always) this.afterGit(() => this.writeOwnSettings([["commit.stageAll", "always", "ask"]]), cx);
  },

  // ── Generating a message (section 7) ───────────────────────────────────────

  generateTip() {
    if (this.generating) return "Stop (Esc)";
    return "Generate commit message";
  },

  canGenerate() {
    return Boolean(this.root) && (this.allFiles ?? []).length > 0;
  },

  // A click while it runs stops waiting (Herdr can't kill the process; its answer is dropped).
  toggleGenerate(cx) {
    if (this.generating) return this.stopGenerating(cx);
    if (!this.canGenerate()) return undefined;
    const { root, on, context } = this;
    const token = (this.generateToken ?? 0) + 1;
    this.generateToken = token;
    this.generateNote = null;
    this.missingInstruction = null;
    cx.spawn(async (cx) => {
      const agent = await this.commitAgent(on);
      this.generating = { name: agent?.name ?? "the agent" };
      cx.notify();
      const paths = (this.stagedCount ? this.allFiles.filter((f) => f.staged) : this.allFiles).map((f) => f.path);
      let message = null;
      let note = null;
      try {
        if (!agent) throw Error(this.settings.commit?.agent === "custom" ? "No custom command is set." : "No agent found.");
        message = await this.askAgent(agent, root, on);
        if (!message) throw Error(`${agent.name} gave no message.`);
      } catch (error) {
        note = `${error.message} Message made from file names.`;
      }
      if (token !== this.generateToken || !this.isCurrent(context)) return;
      this.generating = null;
      this.putMessage(message ?? fallbackMessage(paths));
      this.generateNote = note;
      cx.notify();
    });
    return undefined;
  },

  stopGenerating(cx) {
    this.generateToken = (this.generateToken ?? 0) + 1;
    this.generating = null;
    cx.notify();
  },

  // The agent to ask: the setting (auto, a known agent, or a custom command line).
  async commitAgent(on) {
    const setting = this.settings.commit?.agent ?? "auto";
    if (setting === "custom") {
      const argv = String(this.settings.commit?.command ?? "")
        .split(/\s+/)
        .filter(Boolean);
      return argv.length ? { key: "custom", name: argv[0], argv } : null;
    }
    const known = await knownAgents({ on }).catch(() => []);
    const picked = pickAgent(setting, known);
    return picked ? { ...picked, argv: [...AGENT_COMMANDS[picked.key]] } : null;
  },

  // Reads the diff, the recent subjects and the instructions, and runs the agent with them.
  async askAgent(agent, root, on) {
    const git = (args) => this.git(args, root, on);
    const staged = this.stagedCount > 0;
    // Staged changes, else every change (HEAD may not exist yet in a new repository).
    const against = !staged && this.hasHead ? ["HEAD"] : ["--cached"];
    const diff = await git(["diff", ...against, ...NO_DIFF]);
    const untracked = staged ? [] : this.allFiles.filter((f) => f.fresh).map((f) => `New file: ${f.path}`);
    const subjects = await git(["log", "-5", "--format=%s"]);
    const { text, truncated } = truncateDiff([diff.stdout, ...untracked].filter(Boolean).join("\n"), diffLimit(this.gitPlatform(on), agent.key));
    const instructions = await this.readInstructions(root, on);
    const prompt = messagePrompt({
      repo: this.repoName(),
      branch: this.branchInfo?.branch ?? this.branch ?? "",
      subjects: subjects.code === 0 ? subjects.stdout.split("\n").filter(Boolean) : [],
      instructions,
      truncated,
    });
    const seconds = Math.round(duration(this.settings.commit?.timeout, 60000) / 1000);
    let result;
    try {
      result = await exec(agent.argv[0], [...agent.argv.slice(1), `${prompt}\n\n${text}`], { cwd: root, on, timeout: seconds * 1000 });
    } catch (error) {
      throw Error(agentFailure(agent, String(error?.message ?? error), seconds), { cause: error });
    }
    if (result.code !== 0) {
      const last = (result.stderr || result.stdout).trim().split("\n").pop() ?? "";
      throw Error(`${agent.name} failed: ${last.slice(0, 200)}.`);
    }
    return cleanMessage(result.stdout);
  },

  // The instructions, files first, then the text (Copilot uses both too). A file that can't be read
  // is skipped and named in the hint line. Paths are from the repository's root, or absolute.
  async readInstructions(root, on) {
    const files = this.instructionFiles();
    const out = [];
    for (const file of files) {
      const absolute = file.startsWith("/") || file.startsWith(String.fromCharCode(92)) || /^[a-zA-Z]:/.test(file);
      const path = absolute ? file : `${root}/${file}`;
      const body = await readTextFile(path, { on }).catch(() => null);
      if (body?.trim()) out.push(body.trim());
      else this.missingInstruction = file;
    }
    const text = String(this.settings.commit?.instructionText ?? "").trim();
    return text ? [...out, text] : out;
  },

  instructionFiles() {
    const files = this.settings.commit?.instructionFiles;
    return Array.isArray(files) ? files.filter((f) => typeof f === "string" && f.trim()).map((f) => f.trim()) : [];
  },

  generateButton() {
    return this.canGenerate() || this.generating
      ? PaneButton({ id: "generate", icon: this.generating ? "stop" : "sparkle", label: this.generateTip(), onClick: (cx) => this.toggleGenerate(cx) })
      : div()
          .opacity(0.4)
          .child(PaneButton({ id: "generate", icon: "sparkle", label: "Generate commit message", onClick: () => {} }));
  },

  // ── The instruction popover (section 8) ────────────────────────────────────

  openInstructions() {
    openOverlay({
      mod: "awsome-changes",
      kind: "dialog",
      width: 360,
      height: 620,
      props: { instruction: { context: this.context, root: this.root, on: this.on, files: this.instructionFiles(), commit: this.settings.commit } },
    });
  },

  initInstructionDialog(data, cx) {
    const files = data.files;
    this.instructionContext = data.context;
    this.instrFileId = 0;
    this.instrFiles = files.map((file) => this.newInstructionFile(file));
    this.root = data.root;
    this.on = data.on;
    this.instrText = TextareaState.new({
      placeholder: "e.g. Conventional Commits, imperative mood, under 72 characters",
      rows: 3,
      value: data.commit?.instructionText ?? "",
    });
    this.instrAgent = data.commit?.agent ?? "auto";
    this.instrCommand = InputState.new({ placeholder: "e.g. my-agent --print", value: data.commit?.command ?? "" });
    this.instrMenu = false;
    this.instrMenuIndex = 0;
    this.instrFocus = cx.focus_handle();
    this.instrMenuFocus = cx.focus_handle();
    this.instrFocus.focus();
    cx.spawn(async (cx) => {
      this.instrKnown = await knownAgents({ on: this.on }).catch(() => []);
      cx.notify();
    });
    cx.notify();
  },

  // Done writes the text, the first file (the others stay) and the agent to this mod's own mod.json.
  closeInstructions(save) {
    closeOverlay(props().overlay);
    if (!save) return;
    const files = this.instrFiles.map((file) => file.state.value().trim()).filter(Boolean);
    setShared("awsome-changes.row-action", {
      action: "instruction-save",
      context: this.instructionContext,
      at: Date.now(),
      value: { files, text: this.instrText.value().trim(), agent: this.instrAgent, command: this.instrCommand.value().trim() },
    });
  },

  saveInstructions(value, cx) {
    this.afterGit(
      () =>
        this.writeOwnSettings([
          ["commit.instructionText", value.text, ""],
          ["commit.instructionFiles", value.files, []],
          ["commit.agent", value.agent, "auto"],
          ["commit.command", value.command, ""],
        ]),
      cx,
    );
  },

  newInstructionFile(value = "") {
    return { id: this.instrFileId++, state: InputState.new({ placeholder: "File path", value }) };
  },

  browseInstruction(file, cx) {
    cx.spawn(async (cx) => {
      const picked = await pickFiles({ prompt: "Use" }).catch(() => null);
      const path = picked?.[0];
      if (!path) return;
      const slash = path.split(String.fromCharCode(92)).join("/");
      const root = `${(this.root ?? "").split(String.fromCharCode(92)).join("/")}/`;
      file.state.set_value(slash.toLowerCase().startsWith(root.toLowerCase()) ? slash.slice(root.length) : slash);
      cx.notify();
    });
  },

  agentChoices() {
    return [
      { id: "auto", label: "Auto" },
      { id: "claude", label: "Claude Code" },
      { id: "codex", label: "Codex" },
      { id: "gemini", label: "Gemini" },
      { id: "opencode", label: "OpenCode" },
      { id: "cursor", label: "Cursor" },
      { id: "copilot", label: "Copilot" },
      { id: "custom", label: "Custom command" },
    ];
  },

  instructionDropdown(t, choices) {
    const open = this.instrMenu;
    const setOpen = (value, cx) => {
      this.instrMenu = value;
      this.instrMenuIndex = Math.max(
        0,
        choices.findIndex((c) => c.id === this.instrAgent),
      );
      if (value) this.instrMenuFocus.focus();
      else this.instrFocus.focus();
      cx.notify();
    };
    const pick = (value, cx) => {
      this.instrAgent = value;
      setOpen(false, cx);
    };
    const current = choices.find((c) => c.id === this.instrAgent) ?? choices[0];
    const trigger = h_flex()
      .id("instruction-agent-trigger")
      .w_full()
      .h(28)
      .px(10)
      .gap(6)
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .text_size(13)
      .text_color(t.foreground)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => setOpen(!open, cx))
      .child(div().flex_1().truncate().child(current.label))
      .child(svg(UI("caret-down")).size(12).text_color(t.dim));
    const menu = v_flex()
      .id("instruction-agent-menu")
      .w(200)
      .max_h(300)
      .p(5)
      .gap(1)
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .track_focus(this.instrMenuFocus)
      .on_key_down((e, cx) => {
        if (e.key === "escape") setOpen(false, cx);
        else if (e.key === "up" || e.key === "down") {
          this.instrMenuIndex = (this.instrMenuIndex + (e.key === "down" ? 1 : choices.length - 1)) % choices.length;
          cx.notify();
        } else if (e.key === "enter" || e.key === "space") pick(choices[this.instrMenuIndex].id, cx);
        else return;
        cx.stop_propagation();
      })
      .children(
        choices.map((c, i) =>
          h_flex()
            .id(`instruction-agent-${c.id}`)
            .h(30)
            .px(8)
            .gap(8)
            .items_center()
            .rounded(6)
            .text_size(13)
            .text_color(t.foreground)
            .cursor_pointer()
            .role("list_box_option")
            .aria_selected(c.id === this.instrAgent)
            .when(i === this.instrMenuIndex, (el) => el.aria_active_descendant().bg(t.selected))
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => pick(c.id, cx))
            .child(div().flex_1().truncate().child(c.label))
            .when(c.id === this.instrAgent, (el) => el.child(svg(UI("check")).size(12).text_color(t.accent))),
        ),
      );
    return Select.new("instruction-agent")
      .accessibility_label("Agent")
      .open(open)
      .when(open, (el) => el.track_focus(this.instrFocus))
      .content_focus_handle(this.instrMenuFocus)
      .on_open_change((value, cx) => setOpen(value, cx))
      .child(
        Popup.new("instruction-agent-popup", trigger)
          .anchor("top_right")
          .when(open, (el) => el.content(menu)),
      );
  },

  renderInstructionDialog() {
    const t = theme();
    const label = (text) => div().text_size(13).font_medium().text_color(t.foreground).child(text);
    const textButton = (id, text, onClick) =>
      h_flex()
        .id(id)
        .h(32)
        .px(12)
        .flex_none()
        .items_center()
        .rounded(8)
        .border_1()
        .border_color(t.input)
        .bg(t.raised)
        .text_size(12)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => onClick(cx))
        .child(text);
    const input = (state) =>
      Input.new(state)
        .w_full()
        .h(28)
        .px(8)
        .rounded(7)
        .border_1()
        .border_color(t.border)
        .bg(t.background)
        .font_family(codeFont())
        .text_size(13)
        .text_color(t.foreground);
    const files = this.instrFiles.map((file) =>
      h_flex()
        .id(`instruction-file-row-${file.id}`)
        .w_full()
        .gap(8)
        .items_center()
        .child(div().flex_1().min_w(0).child(input(file.state)))
        .when(!this.on, (el) => el.child(textButton(`instruction-browse-${file.id}`, "Browse…", (cx) => this.browseInstruction(file, cx))))
        .child(
          div()
            .id(`instruction-remove-${file.id}`)
            .size(24)
            .flex_none()
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .cursor_pointer()
            .tooltip("Remove file")
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => {
              this.instrFiles = this.instrFiles.filter((f) => f.id !== file.id);
              cx.notify();
            })
            .child(svg(UI("x")).size(16).text_color(t.muted)),
        ),
    );
    const form = v_flex()
      .id("instruction-form")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .gap(12)
      .child(
        v_flex()
          .gap(4)
          .child(label("Instruction text"))
          .child(TextBox({ id: "instruction-text", state: this.instrText, focused: false, label: "Instruction text", height: 64 })),
      )
      .child(
        v_flex()
          .gap(4)
          .child(label("Instruction files"))
          .children(files)
          .when(files.length === 0, (el) => el.child(div().text_size(12).text_color(t.dim).child("No instruction files")))
          .child(
            textButton("instruction-add", "Add file", (cx) => {
              this.instrFiles.push(this.newInstructionFile());
              cx.notify();
            }),
          ),
      )
      .child(v_flex().gap(4).child(label("Agent")).child(this.instructionDropdown(t, this.agentChoices())))
      .when(this.instrAgent === "custom", (el) => el.child(v_flex().gap(4).child(label("Custom command")).child(input(this.instrCommand))))
      .child(div().text_size(12).text_color(t.muted).child("Files are used before the text."));
    return v_flex()
      .id("instruction-body")
      .size_full()
      .p(18)
      .gap(12)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .text_color(t.foreground)
      .track_focus(this.instrFocus)
      .on_key_down((e, cx) => {
        if (e.key === "escape" && !this.instrMenu) {
          cx.stop_propagation();
          this.closeInstructions(false);
        }
      })
      .child(
        h_flex()
          .items_center()
          .child(div().flex_1().text_size(15).font_semibold().child("Commit instruction"))
          .child(PaneButton({ id: "instruction-close", icon: "x", label: "Close", onClick: () => this.closeInstructions(false) })),
      )
      .child(form)
      .child(
        h_flex()
          .items_center()
          .child(
            div()
              .id("instruction-settings")
              .flex_1()
              .text_size(12)
              .text_color(t.accent)
              .cursor_pointer()
              .on_click(() => {
                closeOverlay(props().overlay);
                run("mod.open", { name: "awsome-config" });
              })
              .child("Open settings"),
          )
          .child(textButton("instruction-done", "Done", () => this.closeInstructions(true))),
      );
  },

  // The line under the button: generating, a fallback's reason, or a replaced message.
  generateHint() {
    if (this.generating) return { text: `Generating with ${this.generating.name}…`, spin: true };
    if (this.generateNote) return { text: this.generateNote, warn: true };
    if (this.missingInstruction) return { text: `Instruction file not found: ${this.missingInstruction}`, warn: true };
    return null;
  },
};
