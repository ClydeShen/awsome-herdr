import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "herdr") return { url: "config-templates-test:herdr", shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "config-templates-test:herdr") {
      return {
        format: "module",
        source: [
          "export const exec = async () => ({ code: 0, stdout: '', stderr: '' });",
          "export const hc = async () => ({ code: 0, stdout: '{}', stderr: '' });",
          "export const home = () => '/home/user';",
          "export const knownAgents = async () => [];",
          "export const readTextFile = async () => null;",
          "export const window = () => ({ platform: 'linux' });",
        ].join("\n"),
        shortCircuit: true,
      };
    }
    return next(url, context);
  },
});

const { formatTemplateMarkdown, mergeAgentsList, parseTemplateMarkdown, validTemplateName } = await import("../../mods/awsome-config/templates.js");

test("validTemplateName accepts safe slugs and rejects path traversal or empty names", () => {
  assert.equal(validTemplateName("codex-reviewer"), "codex-reviewer");
  assert.equal(validTemplateName("  my_agent.v2  "), "my_agent.v2");
  assert.equal(validTemplateName(""), null);
  assert.equal(validTemplateName("../evil"), null);
  assert.equal(validTemplateName("a/b"), null);
  assert.equal(validTemplateName(".hidden"), null);
});

test("parseTemplateMarkdown and formatTemplateMarkdown round-trip frontmatter and body cleanly", () => {
  const formatted = formatTemplateMarkdown({
    name: "codex-reviewer",
    description: "Review: read-only check",
    command: "codex --no-daemon --full-auto",
    body: "Stay read-only.\nReport via hc send.",
  });
  assert.equal(formatted.includes("\r"), false);
  const parsed = parseTemplateMarkdown(formatted);
  assert.deepEqual(parsed, {
    name: "codex-reviewer",
    description: "Review: read-only check",
    command: "codex --no-daemon --full-auto",
    body: "Stay read-only.\nReport via hc send.",
  });
});

test("mergeAgentsList sorts installed agents first and formats run command", () => {
  const out = mergeAgentsList([
    { key: "pi", name: "Pi", run: ["pi"], installed: false },
    { key: "codex", name: "Codex", run: ["codex", "--no-daemon"], installed: true },
    { key: "claude", name: "Claude Code", run: ["claude"], installed: true },
  ]);
  assert.deepEqual(
    out.map((a) => [a.key, a.installed, a.command]),
    [
      ["claude", true, "claude"],
      ["codex", true, "codex --no-daemon"],
      ["pi", false, "pi"],
    ],
  );
});
