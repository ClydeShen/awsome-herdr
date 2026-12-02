import { div } from "gpui-kit";
import { exec, knownAgents, readTextFile } from "herdr";
import { AGENT_COMMANDS, pickAgent, truncateDiff, messagePrompt, cleanMessage, fallbackMessage, diffLimit } from "../git/ops.js";
import { duration } from "../settings.js";
import { PaneButton } from "./ui.js";

const NO_DIFF = ["--no-color", "--no-ext-diff", "--no-textconv"];

function agentFailure(agent, why, seconds) {
  if (/time/i.test(why)) return `${agent.name} took longer than ${seconds}s.`;
  if (/not found|no such|cannot find|ENOENT/i.test(why)) return `${agent.argv[0]} not found.`;
  return `${agent.name} failed: ${why}.`;
}

export const commitGenerateMethods = {
  smartCommit() {
    return (
      this.commitMode !== "amend" &&
      !this.stagedCount &&
      (this.allFiles ?? []).some((f) => f.unstaged && !f.conflict) &&
      this.settings.commit?.stageAll !== "never"
    );
  },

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

    if (always) this.afterGit(() => this.writeOwnSettings([["commit.stageAll", "always", "ask"]]), cx);
  },

  generateTip() {
    if (this.generating) return "Stop (Esc)";
    return "Generate commit message";
  },

  canGenerate() {
    return Boolean(this.root) && (this.allFiles ?? []).length > 0;
  },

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

  async askAgent(agent, root, on) {
    const git = (args) => this.git(args, root, on);
    const staged = this.stagedCount > 0;

    const against = !staged && this.hasHead ? ["HEAD"] : ["--cached"];
    const untracked = staged ? [] : this.allFiles.filter((f) => f.fresh).map((f) => `New file: ${f.path}`);
    const [diff, subjects, instructions] = await Promise.all([
      git(["diff", ...against, ...NO_DIFF]),
      git(["log", "-5", "--format=%s"]),
      this.readInstructions(root, on),
    ]);
    const { text, truncated } = truncateDiff([diff.stdout, ...untracked].filter(Boolean).join("\n"), diffLimit(this.gitPlatform(on), agent.key));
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

  generateHint() {
    if (this.generating) return { text: `Generating with ${this.generating.name}…`, spin: true };
    if (this.generateNote) return { text: this.generateNote, warn: true };
    if (this.missingInstruction) return { text: `Instruction file not found: ${this.missingInstruction}`, warn: true };
    return null;
  },
};
