import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { keys as boundKeys, run, commands, shared, window } from "herdr";
import { CAPTURE, RESERVED, isPlainObject, keyCaps, bareKey, actionName } from "./shared.js";

export const recorderMethods = {
  // Not recording: a caught key does what it does elsewhere (layout section first, then global).
  passOn(key) {
    const all = (boundKeys() ?? []).filter((b) => b.keys === key && b.section !== CAPTURE);
    const hit = all.find((b) => b.section === `layout:${shared("layout")}`) ?? all.find((b) => b.section === "global");
    if (hit) this.runAction(hit.action);
  },

  runAction(action) {
    try {
      if (isPlainObject(action)) return run(action.command, action.args ?? {});
      const s = String(action ?? "");
      if (!s || s === "terminal" || s.startsWith("send:")) return;
      const at = s.indexOf(":");
      if (at < 0) return run(s, {});
      const name = s.slice(0, at),
        value = s.slice(at + 1);
      const arg = ((commands() ?? []).find((c) => c.name === name)?.args ?? [])[0]?.name;
      run(name, arg ? { [arg]: /^[0-9]+$/.test(value) ? Number(value) : value } : {});
    } catch {}
  },

  startRecording(mod, field, cx) {
    this.rec = { id: `${mod.name}:${field.key}`, mod: mod.name, field, held: [], captured: null };
    this.handle.focus();
    cx.notify();
  },

  stopRecording(cx) {
    this.rec = null;
    cx.notify();
  },

  saveRecording(cx) {
    const r = this.rec;
    if (!r?.captured) return this.stopRecording(cx);
    if (this.keyProblem(r)?.block) return cx.notify();
    this.rec = null;
    this.change(r.mod, [[r.field.key, r.captured]], cx);
    cx.notify();
  },

  // What is wrong with the recorded key, if anything. block: it can't be saved.
  keyProblem(r) {
    const k = r?.captured;
    if (!k) return null;
    if (k === RESERVED) return { block: true, text: "Herdr keeps this key for its emergency reset. Pick another." };
    const section = r.field.section ?? "global";
    if (section === "global" && bareKey(k)) return { block: true, text: "Needs Ctrl, Alt or Cmd." };
    const hit = (boundKeys() ?? []).find((b) => b.keys === k && b.section !== CAPTURE && actionName(b.action) !== r.field.action);
    if (!hit) return null;
    const what = actionName(hit.action);
    return { block: false, text: hit.section === section ? `Already used by ${what}. Saving moves it here.` : `Already used by ${what} in ${hit.section}.` };
  },

  keyField(t, mod, field, value) {
    const id = `${mod.name}:${field.key}`;
    const rec = this.rec?.id === id ? this.rec : null;
    const current = value === undefined ? field.default : value;
    const shown = rec ? (rec.captured ?? (rec.held.length ? rec.held.join("-") : null)) : current;
    const caps = keyCaps(shown, window()?.platform === "macos");
    const box = h_flex()
      .id(`bc-key-${id}`)
      .h(28)
      .min_w(160)
      .px(6)
      .gap(4)
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(rec ? t.accent : t.border)
      .bg(t.background)
      .cursor_pointer()
      .tooltip(rec ? "Enter to save, Esc to cancel" : "Click and press the new shortcut")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => (rec ? null : this.startRecording(mod, field, cx)))
      .children(caps.map((c) => this.kbd(t, c)))
      .when(!caps.length, (el) =>
        el.child(
          div()
            .px(2)
            .text_size(12.5)
            .text_color(t.muted)
            .child(rec ? "Press a shortcut" : "None"),
        ),
      );
    const button = rec
      ? this.iconButton(t, `bc-keybtn-${id}`, "x", "Cancel (Esc)", (cx) => this.stopRecording(cx))
      : this.iconButton(t, `bc-keybtn-${id}`, "pencil-simple", "Change shortcut", (cx) => this.startRecording(mod, field, cx));
    return h_flex().gap(8).items_center().child(box).child(button);
  },
};
