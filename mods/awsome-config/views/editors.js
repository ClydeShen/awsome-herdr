import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Textarea } from "gpui-base";
import { pickFiles } from "herdr";
import { getPath, showValue } from "../model.js";

export const editorMethods = {
  makeFileEntry(mod, field, index, value) {
    const state = InputState.new({ placeholder: "File path", value });
    const entry = { state, focused: false, shown: value };
    const commit = (cx) => {
      const now = this.mods.find((m) => m.name === mod.name);
      const current = Array.isArray(getPath(now?.manifest?.settings, field.key)) ? getPath(now.manifest.settings, field.key) : (field.default ?? []);
      const previous = current[index];
      if (previous === undefined) return;
      const typed = entry.state.value().trim();
      if (typed === previous) return;
      if (typed === "") this.changeFileList(mod.name, field.key, { kind: "remove", previous }, cx);
      else this.changeFileList(mod.name, field.key, { kind: "replace", index, previous, path: typed }, cx);
    };
    state.on("focus", (_e, cx) => {
      entry.focused = true;
      cx.notify();
    });
    state.on("blur", (_e, cx) => {
      entry.focused = false;
      commit(cx);
    });
    state.on("submit", (_e, cx) => commit(cx));
    return entry;
  },

  makeFileInputs(mod, field) {
    const id = `${mod.name}:${field.key}`;
    const raw = getPath(mod.manifest.settings, field.key);
    const files = Array.isArray(raw) ? raw : (field.default ?? []);
    const existing = this.fileInputs[id] ?? [];
    this.fileInputs[id] = files.map((file, i) => {
      const prev = existing[i];
      if (prev) {
        if (!prev.focused && prev.shown !== file) {
          prev.state.set_value(file);
          prev.shown = file;
        }
        return prev;
      }
      return this.makeFileEntry(mod, field, i, file);
    });
  },

  addFileDraft(mod, field, cx) {
    const id = `${mod.name}:${field.key}`;
    if (!this.fileDrafts[id]) this.fileDrafts[id] = [];
    const draftId = this.nextDraftId++;
    const state = InputState.new({ placeholder: "File path" });
    const draft = { id: draftId, state, focused: false };
    const commit = (cx) => {
      const typed = draft.state.value().trim();
      if (!typed) return;
      this.fileDrafts[id] = (this.fileDrafts[id] ?? []).filter((d) => d.id !== draftId);
      this.changeFileList(mod.name, field.key, { kind: "add", paths: [typed] }, cx);
    };
    state.on("focus", (_e, cx) => {
      draft.focused = true;
      cx.notify();
    });
    state.on("blur", (_e, cx) => {
      draft.focused = false;
      commit(cx);
    });
    state.on("submit", (_e, cx) => commit(cx));
    this.fileDrafts[id].push(draft);
    draft.state.focus();
    cx.notify();
  },

  browseFileDraft(mod, field, draftId, cx) {
    const id = `${mod.name}:${field.key}`;
    cx.spawn(async (cx) => {
      try {
        const paths = await pickFiles({ prompt: "Select", multiple: true });
        if (!paths?.length) return;
        this.fileDrafts[id] = (this.fileDrafts[id] ?? []).filter((d) => d.id !== draftId);
        this.changeFileList(mod.name, field.key, { kind: "add", paths }, cx);
      } catch (error) {
        this.notes[id] = `Couldn't choose file: ${error.message}`;
        cx.notify();
      }
    });
  },

  multilineBox(t, mod, field, value) {
    const id = `${mod.name}:${field.key}`;
    const box = this.inputs[id];
    const shown = showValue(value);
    if (!box) return div().text_size(13).text_color(t.dim).child(shown);
    if (!box.focused && box.shown !== shown) {
      box.state.set_value(shown);
      box.shown = shown;
      delete this.notes[id];
    }
    let border = t.border;
    if (this.notes[id]) border = t.ansi1;
    else if (box.focused) border = t.accent;
    return div()
      .w_full()
      .h(64)
      .px(8)
      .py(6)
      .rounded(7)
      .border_1()
      .border_color(border)
      .bg(t.background)
      .text_size(13)
      .child(Textarea.new(box.state).size_full().text_color(t.foreground));
  },

  fileListRow(t, id, entry, browseId, onBrowse, removeId, onRemove) {
    return h_flex()
      .w_full()
      .gap(8)
      .items_center()
      .child(
        div()
          .flex_1()
          .min_w(0)
          .h(28)
          .px(8)
          .flex()
          .items_center()
          .rounded(7)
          .border_1()
          .border_color(entry.focused ? t.accent : t.border)
          .bg(t.background)
          .font_family("JetBrains Mono")
          .text_size(13)
          .child(Input.new(entry.state).h(26).w_full().text_color(t.foreground)),
      )
      .child(this.button(t, browseId, "Browse…", onBrowse).on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
      .child(this.iconButton(t, removeId, "x", "Remove file", onRemove));
  },

  fileListEditor(t, mod, field, value) {
    const id = `${mod.name}:${field.key}`;
    const files = Array.isArray(value) ? value : (field.default ?? []);
    const entries = this.fileInputs[id] ?? [];
    const drafts = this.fileDrafts[id] ?? [];
    const rows = files.map((file, i) => {
      const entry = entries[i];
      if (!entry) return div().text_size(13).font_family("JetBrains Mono").text_color(t.dim).child(file);
      return this.fileListRow(
        t,
        id,
        entry,
        `bc-file-browse-${id}-${i}`,
        (cx) => this.browseFileList(mod.name, field.key, { index: i, previous: file }, cx),
        `bc-file-remove-${id}-${i}`,
        (cx) => this.changeFileList(mod.name, field.key, { kind: "remove", previous: file }, cx),
      );
    });
    const draftRows = drafts.map((draft) =>
      this.fileListRow(
        t,
        id,
        draft,
        `bc-file-draft-browse-${id}-${draft.id}`,
        (cx) => this.browseFileDraft(mod, field, draft.id, cx),
        `bc-file-draft-remove-${id}-${draft.id}`,
        (cx) => {
          this.fileDrafts[id] = (this.fileDrafts[id] ?? []).filter((d) => d.id !== draft.id);
          cx.notify();
        },
      ),
    );
    const allRows = [...rows, ...draftRows];
    return v_flex()
      .w_full()
      .gap(8)
      .children(allRows)
      .when(allRows.length === 0, (el) => el.child(div().text_size(12).text_color(t.dim).child("No instruction files")))
      .child(h_flex().child(this.button(t, `bc-file-add-${id}`, "Add file", (cx) => this.addFileDraft(mod, field, cx))));
  },
};
