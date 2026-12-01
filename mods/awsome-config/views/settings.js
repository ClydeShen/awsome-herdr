import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Checkbox } from "gpui-base";
import { boundKeyFor, getPath, problemWith, parseInput, showValue, isChanged, isVisible } from "../model.js";
import { S, I, INSTALLED } from "./shared.js";

export const settingsMethods = {
  // Text boxes for the settings typed in. Herdr allows making them only outside render,
  // so they're made here, after each load.
  makeInputs() {
    for (const mod of this.mods) {
      if (!mod.manifest) continue;
      for (const field of mod.fields) {
        if (field.editor === "file-list") this.makeFileInputs(mod, field);
        else if (this.usesBox(field, getPath(mod.manifest.settings, field.key))) this.makeInput(mod.name, field);
      }
    }
  },

  usesBox(field, value) {
    const shown = value === undefined ? field.default : value;
    if (field.editor === "file-list") return false;
    if (field.type === "boolean") return false;
    if (field.type === "key") return false; // recorded, never typed
    if (field.type === "choice" && field.choices) return false;
    return !(field.type === "number" && typeof shown === "number");
  },

  makeInput(name, field) {
    const id = `${name}:${field.key}`;
    if (this.inputs[id]) return;
    const value = getPath(this.mods.find((m) => m.name === name)?.manifest?.settings, field.key);
    const placeholder = field.placeholder ?? (field.default === undefined ? "" : showValue(field.default));
    const opts = { placeholder, value: showValue(value) };
    const state = field.editor === "multiline" ? TextareaState.new({ ...opts, rows: 3 }) : InputState.new(opts);
    const box = (this.inputs[id] = { state, focused: false, shown: showValue(value) });
    // Saves on Enter or when the box loses focus.
    const commit = (cx) => {
      const now = this.mods.find((m) => m.name === name);
      const f = now?.manifest && now.fields.find((x) => x.key === field.key);
      if (!f) return;
      const typed = state.value();
      if (typed === showValue(getPath(now.manifest.settings, f.key))) return;
      const parsed = parseInput(f, typed);
      if (parsed.error) this.notes[id] = parsed.error;
      else {
        delete this.notes[id];
        this.change(name, [[f.key, parsed.value]], cx);
      }
      cx.notify();
    };
    state.on("focus", (_e, cx) => {
      box.focused = true;
      cx.notify();
    });
    state.on("blur", (_e, cx) => {
      box.focused = false;
      commit(cx);
    });
    if (field.editor !== "multiline") state.on("submit", (_e, cx) => commit(cx));
  },

  textBox(t, mod, field, value) {
    const id = `${mod.name}:${field.key}`;
    const box = this.inputs[id];
    if (!box) return div().text_size(13).text_color(t.dim).child(showValue(value));
    // Follow the file while the person isn't typing in it.
    if (!box.focused && box.shown !== showValue(value)) {
      box.state.set_value(showValue(value));
      box.shown = showValue(value);
      delete this.notes[id];
    }
    return div()
      .w(field.type === "text" || field.type === "list" ? 240 : 120)
      .h(28)
      .px(8)
      .flex()
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(this.notes[id] ? t.ansi1 : box.focused ? t.accent : t.border)
      .bg(t.background)
      .text_size(13)
      .when(Boolean(field.mono), (el) => el.font_family("JetBrains Mono"))
      .child(Input.new(box.state).h(26).w_full().text_color(t.foreground));
  },

  control(t, mod, field, value) {
    const id = `bc-${mod.name}-${field.key}`;
    const set = (v, cx) => this.change(mod.name, [[field.key, v]], cx);
    const shown = value === undefined ? field.default : value;
    if (field.type === "boolean") return this.toggle(t, id, shown === true, (cx) => set(shown !== true, cx));
    if (field.type === "key") return this.keyField(t, mod, field, value);
    if (field.type === "choice" && field.choices)
      return Object.keys(field.choices).length <= 4
        ? this.segments(t, id, field.choices, shown, (v, cx) => set(v, cx))
        : this.dropdown(t, id, field.title, field.choices, shown, (v, cx) => set(v, cx));
    if (field.type === "number" && typeof shown === "number") {
      const clamp = (v) => Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, v));
      return h_flex()
        .gap(6)
        .items_center()
        .child(this.stepper(t, id, shown, field.step, (by, cx) => set(clamp(shown + by), cx)))
        .when(Boolean(field.unit), (el) => el.child(div().text_size(12.5).text_color(t.dim).child(field.unit)));
    }
    return this.textBox(t, mod, field, value);
  },

  // One setting: title (and only if needed one line) on the left; the control, then a fixed reset
  // slot, on the right, so every control and every reset icon share one right edge.
  row(t, mod, field, last) {
    const id = `${mod.name}:${field.key}`;
    const value = field.type === "key" ? boundKeyFor(this.keys, field.action, field.section, field.default) : getPath(mod.manifest.settings, field.key);
    const problem = this.notes[id] ?? problemWith(field, value);
    const changed = isChanged(field, value);
    const recording = this.rec?.id === id ? (this.keyProblem(this.rec) ?? { text: "Enter to save \u00b7 Esc to cancel", hint: true }) : null;
    const labelBlock = v_flex()
      .flex_1()
      .min_w(0)
      .gap(S.titleDescGap)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(div().id(`bc-title-${id}`).text_size(S.titleText).font_medium().text_color(t.foreground).tooltip(field.key).child(field.title))
          .when(changed, (el) => el.child(div().size(S.changedDot).rounded_full().bg(t.accent))),
      )
      .when(Boolean(field.description), (el) =>
        el.child(div().text_size(S.descText).line_height(`${S.descLine}px`).text_color(t.muted).child(field.description)),
      )
      .when(Boolean(problem), (el) => el.child(div().text_size(S.descText).text_color(t.blocked).child(problem)))
      .when(Boolean(recording), (el) =>
        el.child(
          div()
            .text_size(S.descText)
            .text_color(recording.hint ? t.muted : recording.block ? t.blocked : t.working)
            .child(recording.text),
        ),
      );
    const resetSlot = div()
      .w(S.resetSlot)
      .flex_none()
      .when(changed, (el) =>
        el.child(
          this.iconButton(t, `bc-reset-${id}`, "arrow-counter-clockwise", `Reset to ${showValue(field.default) || "the default"}`, (cx) =>
            this.reset(mod, field, cx),
          ),
        ),
      );
    if (field.editor === "multiline" || field.editor === "file-list") {
      return v_flex()
        .w_full()
        .px(S.rowPadX)
        .py(S.rowPadY)
        .gap(10)
        .when(!last, (el) => el.border_b(1).border_color(t.border))
        .child(h_flex().w_full().gap(S.rowGap).items_center().child(labelBlock).child(resetSlot))
        .child(field.editor === "multiline" ? this.multilineBox(t, mod, field, value) : this.fileListEditor(t, mod, field, value));
    }
    return h_flex()
      .w_full()
      .min_h(S.rowPadY * 2 + 28) // every row as tall as one with a 28px control, whatever its control
      .px(S.rowPadX)
      .py(S.rowPadY)
      .gap(S.rowGap)
      .items_center()
      .when(!last, (el) => el.border_b(1).border_color(t.border))
      .child(labelBlock)
      .child(
        h_flex()
          .flex_none()
          .gap(8)
          .items_center()
          .child(this.control(t, mod, field, value))
          .child(resetSlot),
      );
  },

  // When an update put the shipped values back over the person's own.
  // What an update (or anything else) put back over the person's values: each one, yours then now.
  lostBanner(t, mod) {
    const keys = Object.keys(mod.lost);
    const updated = mod.kept?.version && mod.manifest?.version && mod.kept.version !== mod.manifest.version;
    const ticked = keys.filter((key) => !this.unticked.has(`${mod.name}:${key}`)).length;
    const restoreLabel = ticked === keys.length ? "Restore mine" : ticked === 0 ? "Keep the new values" : `Restore ${ticked}, keep ${keys.length - ticked}`;
    const which = keys.length === 1 ? "one of your settings" : `${keys.length} of your settings`;
    const shown = (value, field) => (value === undefined || showValue(value) === "" ? "empty" : (field?.choices?.[value] ?? showValue(value)));
    return v_flex()
      .mt(14)
      .p(12)
      .gap(10)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .child(
        div()
          .text_size(13)
          .text_color(t.foreground)
          .child(
            updated
              ? `Updating ${this.titleOf(mod)} from ${mod.kept.version} to ${mod.manifest.version} reset ${which}:`
              : `Something outside Awsome Config put back ${which}:`,
          ),
      )
      .child(
        v_flex()
          .gap(4)
          .children(
            keys.map((key) => {
              const field = mod.fields.find((f) => f.key === key);
              const now = getPath(mod.manifest?.settings, key) ?? field?.default;
              const id = `${mod.name}:${key}`;
              const on = !this.unticked.has(id);
              return Checkbox.new(`bc-pick-${id}`)
                .checked(on)
                .on_change((checked, cx) => {
                  if (checked) this.unticked.delete(id);
                  else this.unticked.add(id);
                  cx.notify();
                })
                .accessibility_label(`Restore ${field?.title ?? key}`)
                .flex()
                .gap(8)
                .items_center()
                .cursor_pointer()
                .text_size(12.5)
                .child(
                  div()
                    .size(15)
                    .flex_none()
                    .flex()
                    .items_center()
                    .justify_center()
                    .rounded(4)
                    .border_1()
                    .border_color(on ? t.accent : t.border)
                    .bg(on ? t.accent : t.background)
                    .when(on, (el) => el.child(svg(I("check")).size(11).text_color(t.accent_foreground))),
                )
                .child(
                  div()
                    .w(150)
                    .flex_none()
                    .truncate()
                    .text_color(t.muted)
                    .child(field?.title ?? key),
                )
                .child(div().font_family("JetBrains Mono").text_color(t.foreground).child(shown(mod.lost[key], field)))
                .child(div().text_color(t.dim).child("→"))
                .child(
                  div()
                    .font_family("JetBrains Mono")
                    .text_color(t.dim)
                    .child(`${shown(now, field)}${getPath(mod.manifest?.settings, key) === undefined ? " (default)" : ""}`),
                );
            }),
          ),
      )
      .child(h_flex().child(this.button(t, `bc-restore-${mod.name}`, restoreLabel, (cx) => this.restore(mod, cx))));
  },

  page(t, mod) {
    if (this.section === INSTALLED) return this.installedPage(t);
    const fields = mod.manifest ? mod.fields : [];
    const changed = fields.filter((f) => isChanged(f, getPath(mod.manifest.settings, f.key)));
    const visibleFields = fields.filter((f) => isVisible(f, mod.manifest?.settings, fields));
    // Grouped by the first part of the key. Ungrouped settings and one-setting groups share the
    // first card, with no heading (docs/REQUIREMENTS.md 3: no heading for a group of one).
    const named = new Map();
    for (const field of visibleFields) {
      const name = field.key.includes(".") ? field.key.split(".")[0] : "";
      if (!named.has(name)) named.set(name, []);
      named.get(name).push(field);
    }
    const general = [];
    const groups = [];
    for (const [name, list] of named) {
      if (!name || list.length < 2) general.push(...list);
      else groups.push({ name, title: mod.schema?.properties?.settings?.properties?.[name]?.title ?? name.replaceAll("_", " "), fields: list });
    }
    if (general.length) groups.unshift({ name: "", title: "", fields: general });
    const saveNote = this.notes[`${mod.name}:*`];
    const where = `mods/${mod.name}/mod.json${mod.manifest?.version ? ` \u00b7 ${mod.manifest.version}` : ""}`;
    return v_flex()
      .gap(S.sectionGap)
      .child(
        h_flex()
          .h(S.headerRow)
          .px(S.headingIndent)
          .items_center()
          .child(
            div()
              .id("bc-page-title")
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(15)
              .font_semibold()
              .text_color(t.foreground)
              .tooltip(where)
              .child(this.titleOf(mod)),
          )
          .child(
            this.iconButton(
              t,
              `bc-reset-all-${mod.name}`,
              "arrow-counter-clockwise",
              changed.length ? "Reset all settings to their defaults" : "Nothing to reset",
              (cx) =>
                this.change(
                  mod.name,
                  changed.map((f) => [f.key, f.default]),
                  cx,
                ),
              changed.length === 0,
            ),
          ),
      )
      .when(Boolean(mod.error), (el) => el.child(div().px(S.headingIndent).text_size(13).text_color(t.blocked).child(mod.error)))
      .when(Boolean(saveNote), (el) => el.child(div().px(S.headingIndent).text_size(13).text_color(t.blocked).child(saveNote)))
      .when(Object.keys(mod.lost).length > 0, (el) => el.child(this.lostBanner(t, mod)))
      .children(
        groups.map((g) =>
          v_flex()
            .gap(S.sectionTitleGap)
            .when(Boolean(g.title), (el) => el.child(div().px(S.headingIndent).text_size(S.sectionTitle).font_medium().text_color(t.muted).child(g.title)))
            .child(
              v_flex()
                .rounded(S.cardRadius)
                .border_1()
                .border_color(t.border)
                .bg(t.popover)
                .children(g.fields.map((f, i) => this.row(t, mod, f, i === g.fields.length - 1))),
            ),
        ),
      );
  },
};
