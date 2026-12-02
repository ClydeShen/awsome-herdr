import test from "node:test";
import assert from "node:assert/strict";
import { editFileList, editManifest, fieldsOf, isVisible } from "../../mods/awsome-config/model.js";

function syntheticCommitSchema() {
  return {
    properties: {
      settings: {
        properties: {
          commit: {
            type: "object",
            properties: {
              agent: {
                type: "string",
                enum: ["auto", "claude", "custom"],
                default: "auto",
              },
              instructionText: {
                type: "string",
                default: "",
                "x-editor": "multiline",
                "x-placeholder": "Enter commit instructions",
              },
              instructionFiles: {
                type: "array",
                items: { type: "string" },
                default: [],
                "x-editor": "file-list",
              },
              command: {
                type: "string",
                "x-when": { "commit.agent": "custom" },
                "x-mono": true,
                "x-placeholder": "custom-agent --flag",
              },
            },
          },
        },
      },
    },
  };
}

test("schema editor hints apply only to matching setting types", () => {
  const schema = {
    properties: {
      settings: {
        properties: {
          text: { type: "string", "x-editor": "multiline" },
          files: { type: "array", items: { type: "string" }, "x-editor": "file-list" },
          invalid: { type: "boolean", "x-editor": "file-list" },
        },
      },
    },
  };
  const fields = fieldsOf(schema, {}, "windows");
  assert.deepEqual(
    fields.map((field) => [field.key, field.editor]),
    [
      ["text", "multiline"],
      ["files", "file-list"],
      ["invalid", null],
    ],
  );
});

test("file list edits preserve commas and concurrent additions", () => {
  const first = "docs/style,review.md";
  const files = [first, "docs/other.md"];
  assert.deepEqual(editFileList(files, { kind: "add", paths: ["docs/new,file.md"] }).value, [...files, "docs/new,file.md"]);
  assert.deepEqual(editFileList(["concurrent.md", ...files], { kind: "remove", previous: first }).value, ["concurrent.md", "docs/other.md"]);
  assert.deepEqual(editFileList(files, { kind: "replace", index: 0, previous: first, path: "new,name.md" }).value, ["new,name.md", files[1]]);
  assert.ok(editFileList(["concurrent.md", ...files], { kind: "replace", index: 0, previous: first, path: "new.md" }).error);
  assert.ok(editFileList([first, first], { kind: "remove", previous: first }).error);
  assert.deepEqual(files, [first, "docs/other.md"]);
});

test("synthetic commit schema marks multiline text, file-list, and conditional custom command", () => {
  const schema = syntheticCommitSchema();
  const fields = fieldsOf(schema, {}, "windows");
  const byKey = Object.fromEntries(fields.map((f) => [f.key, f]));

  assert.equal(byKey["commit.instructionText"].editor, "multiline");
  assert.equal(byKey["commit.instructionText"].placeholder, "Enter commit instructions");
  assert.equal(byKey["commit.instructionFiles"].editor, "file-list");
  assert.deepEqual(byKey["commit.command"].when, { "commit.agent": "custom" });
  assert.equal(byKey["commit.command"].mono, true);
  assert.equal(byKey["commit.command"].placeholder, "custom-agent --flag");

  assert.equal(isVisible(byKey["commit.command"], {}, fields), false);
  assert.equal(isVisible(byKey["commit.command"], { commit: { agent: "auto" } }, fields), false);
  assert.equal(isVisible(byKey["commit.command"], { commit: { agent: "claude" } }, fields), false);
  assert.equal(isVisible(byKey["commit.command"], { commit: { agent: "custom" } }, fields), true);
});

test("editManifest preserves commas in instructionFiles, newlines in instructionText, and removes defaults", () => {
  const schema = syntheticCommitSchema();
  const fields = fieldsOf(schema, {}, "windows");
  const filesField = fields.find((f) => f.key === "commit.instructionFiles");
  const textField = fields.find((f) => f.key === "commit.instructionText");

  const files = ["docs/rules/commit-instructions.md", "docs/style,review.md"];
  let raw = editManifest("{}\n", filesField, files);
  raw = editManifest(raw, textField, "Line one\nLine two");
  const saved = JSON.parse(raw);
  assert.deepEqual(saved.settings.commit.instructionFiles, files);
  assert.equal(saved.settings.commit.instructionText, "Line one\nLine two");

  raw = editManifest(raw, filesField, []);
  raw = editManifest(raw, textField, "");
  assert.deepEqual(JSON.parse(raw), {});
});
