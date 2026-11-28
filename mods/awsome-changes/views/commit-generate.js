// The commit box's AI parts and smart commit (docs/REQUIREMENTS.md §4.11 sections 4, 7, 8): a
// commit message written by an agent's command line, the instruction popover, and committing with
// nothing staged (VS Code's smart commit).
import { div } from "gpui-kit";
import { h_flex, v_flex, Popover, Input, InputState, TextareaState } from "gpui-base";
import { exec, knownAgents, readTextFile, pickFiles, run, theme } from "herdr";
import { AGENT_COMMANDS, pickAgent, truncateDiff, messagePrompt, cleanMessage, fallbackMessage, diffLimit } from "../git/ops.js";
import { duration } from "../settings.js";
import { PaneButton, TextBox, MenuOption, codeFont } from "./ui.js";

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

  // ── The two buttons in the box and its hint line ───────────────────────────

  boxTools() {
    const instructions = Boolean(String(this.settings.commit?.instructionText ?? "").trim()) || this.instructionFiles().length > 0;
    return h_flex()
      .absolute()
      .right(4)
      .bottom(4)
      .gap(2)
      .child(
        this.canGenerate() || this.generating
          ? PaneButton({ id: "generate", icon: this.generating ? "stop" : "sparkle", label: this.generateTip(), onClick: (cx) => this.toggleGenerate(cx) })
          : div()
              .opacity(0.4)
              .child(PaneButton({ id: "generate", icon: "sparkle", label: "Generate commit message", onClick: () => {} })),
      )
      .child(this.instructionPopover(instructions));
  },

  // ── The instruction popover (section 8) ────────────────────────────────────

  openInstructions(cx) {
    const files = this.instructionFiles();
    this.instrText = TextareaState.new({
      placeholder: "e.g. Conventional Commits, imperative mood, under 72 characters",
      rows: 3,
      value: this.settings.commit?.instructionText ?? "",
    });
    this.instrFile = InputState.new({ placeholder: "No file", value: files[0] ?? "" });
    this.instrAgent = this.settings.commit?.agent ?? "auto";
    this.instrCommand = InputState.new({ placeholder: "e.g. my-agent --print", value: this.settings.commit?.command ?? "" });
    this.instrMore = Math.max(0, files.length - 1);
    this.instrOpen = true;
    cx.spawn(async (cx) => {
      this.instrKnown = await knownAgents({ on: this.on }).catch(() => []);
      cx.notify();
    });
    cx.notify();
  },

  // Done writes the text, the first file (the others stay) and the agent to this mod's own mod.json.
  closeInstructions(save, cx) {
    this.instrOpen = false;
    cx.notify();
    if (!save) return;
    const file = this.instrFile.value().trim();
    const files = [...(file ? [file] : []), ...this.instructionFiles().slice(1)];
    this.afterGit(
      () =>
        this.writeOwnSettings([
          ["commit.instructionText", this.instrText.value().trim(), ""],
          ["commit.instructionFiles", files, []],
          ["commit.agent", this.instrAgent, "auto"],
          ["commit.command", this.instrCommand.value().trim(), ""],
        ]),
      cx,
    );
  },

  browseInstruction(cx) {
    cx.spawn(async (cx) => {
      const picked = await pickFiles({ prompt: "Use" }).catch(() => null);
      const path = picked?.[0];
      if (!path) return;
      const slash = path.split(String.fromCharCode(92)).join("/");
      const root = `${(this.root ?? "").split(String.fromCharCode(92)).join("/")}/`;
      this.instrFile.set_value(slash.toLowerCase().startsWith(root.toLowerCase()) ? slash.slice(root.length) : slash);
      cx.notify();
    });
  },

  agentChoices() {
    const known = (this.instrKnown ?? []).filter((k) => k.installed && Object.prototype.hasOwnProperty.call(AGENT_COMMANDS, k.key));
    const auto = pickAgent("auto", this.instrKnown ?? []);
    return [
      { id: "auto", label: auto ? `Auto (${auto.name})` : "Auto" },
      ...known.map((k) => ({ id: k.key, label: k.name })),
      { id: "custom", label: "Custom command…" },
    ];
  },

  instructionPopover(hasInstructions) {
    const t = theme();
    const trigger = h_flex()
      .relative()
      .child(
        PaneButton({
          id: "instruction",
          icon: "file-text",
          label: "Commit instruction",
          active: this.instrOpen,
          onClick: (cx) => (this.instrOpen ? this.closeInstructions(false, cx) : this.openInstructions(cx)),
        }),
      )
      .when(hasInstructions, (el) => el.child(div().absolute().top(1).right(1).size(6).rounded_full().bg(t.accent)));
    if (!this.instrOpen) return trigger;
    const label = (text) => div().text_size(11.5).text_color(t.muted).child(text);
    const choices = this.agentChoices();
    const current = choices.find((c) => c.id === this.instrAgent) ?? choices[0];
    const textButton = (id, text, onClick) =>
      h_flex()
        .id(id)
        .h(30)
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
    const body = v_flex()
      .id("instruction-body")
      .w(360)
      .p(12)
      .gap(10)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .text_size(12)
      .text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        cx.stop_propagation();
        this.closeInstructions(false, cx);
      })
      .child(
        h_flex()
          .items_center()
          .child(div().flex_1().text_size(13).font_semibold().child("Commit instruction"))
          .child(PaneButton({ id: "instruction-close", icon: "x", label: "Close", onClick: (cx) => this.closeInstructions(false, cx) })),
      )
      .child(
        v_flex()
          .gap(4)
          .child(label("Instruction text"))
          .child(TextBox({ id: "instruction-text", state: this.instrText, focused: false, label: "Instruction text", height: 64 })),
      )
      .child(
        v_flex()
          .gap(4)
          .child(label("Instruction file"))
          .child(
            h_flex()
              .gap(8)
              .child(
                Input.new(this.instrFile)
                  .flex_1()
                  .h(30)
                  .px(10)
                  .rounded(8)
                  .border_1()
                  .border_color(t.border)
                  .font_family(codeFont())
                  .text_size(12)
                  .text_color(t.foreground),
              )
              .when(!this.on, (el) => el.child(textButton("instruction-browse", "Browse…", (cx) => this.browseInstruction(cx)))),
          ),
      )
      .child(
        v_flex()
          .gap(4)
          .child(label("Agent"))
          .child(
            v_flex()
              .gap(1)
              .children(
                choices.map((c) =>
                  MenuOption({
                    id: `instruction-agent-${c.id}`,
                    icon: UI(c.id === "custom" ? "terminal" : "robot"),
                    label: c.label,
                    selected: c.id === current.id,
                    onClick: (cx) => {
                      this.instrAgent = c.id;
                      cx.notify();
                    },
                  }),
                ),
              ),
          ),
      )
      // A custom command line: the prompt and diff are added as its last argument (section 7).
      .when(this.instrAgent === "custom", (el) =>
        el.child(
          v_flex()
            .gap(4)
            .child(label("Custom command"))
            .child(
              Input.new(this.instrCommand)
                .h(30)
                .px(10)
                .rounded(8)
                .border_1()
                .border_color(t.border)
                .font_family(codeFont())
                .text_size(12)
                .text_color(t.foreground),
            ),
        ),
      )
      .when(this.instrMore > 0, (el) => el.child(div().text_size(11.5).text_color(t.muted).child(`+${this.instrMore} more in settings`)))
      .child(div().text_size(11.5).text_color(t.muted).whitespace_normal().child("Both are used, the file first."))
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
              .on_click(() => run("mod.open", { name: "awsome-config" }))
              .child("Open settings"),
          )
          .child(textButton("instruction-done", "Done", (cx) => this.closeInstructions(true, cx))),
      );
    return Popover.new("instruction-popover")
      .open(true)
      .anchor("bottom_right")
      .on_open_change((open, cx) => {
        if (!open) this.closeInstructions(false, cx);
      })
      .trigger(trigger)
      .content(body);
  },

  // The line under the button: generating, a fallback's reason, or a replaced message.
  generateHint() {
    if (this.generating) return { text: `Generating with ${this.generating.name}…`, spin: true };
    if (this.generateNote) return { text: this.generateNote, warn: true };
    if (this.missingInstruction) return { text: `Instruction file not found: ${this.missingInstruction}`, warn: true };
    return null;
  },
};
