import test from "node:test";
import assert from "node:assert/strict";
import { editFileList, fieldsOf } from "../../mods/awsome-config/model.js";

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
