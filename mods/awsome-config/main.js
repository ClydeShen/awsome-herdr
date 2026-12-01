// Awsome Config: every installed mod's settings in one dialog, drawn like
// Herdr's own Settings. Values stay in each mod's mod.json `settings` block,
// where the mod (and any helper beside it) already reads them, and Herdr
// reloads a mod when that file is saved. A copy of what the person changed is
// kept in data/awsome-config/ under the app home, outside every mod, so values an
// update wiped can be put back.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, InputState } from "gpui-base";
import { mkdir, readdir } from "fs/promises";
import { appHome, home, exec, readTextFile, writeTextFile, theme, props, closeOverlay, run, window, layout, nextCommand, watchFolder, checking } from "herdr";
import { fieldsOf, lostValues, installedRows, shippedMods, modTitle } from "./model.js";
import { pickListMods } from "./shell.js";
import { CAPTURE, RESERVED, MODIFIERS, isPlainObject, keyParts, S, UI, INSTALLED } from "./views/shared.js";
import { recorderMethods } from "./views/recorder.js";
import { widgetMethods } from "./views/widgets.js";
import { dropdownMethods } from "./views/dropdown.js";
import { changesMethods } from "./views/changes.js";
import { settingsMethods } from "./views/settings.js";
import { editorMethods } from "./views/editors.js";
import { installedMethods } from "./views/installed.js";

const POLL_MS = 3000;

// The move of the kept copies from their old folder: started at most once per Herdr start.
let migration = null;

class AwsomeConfig extends View {
  init(_props, cx) {
    this.mods = [];
    this.installed = []; // every mod folder, for the Installed page
    this.keys = null; // keys.json, to tell which mods open by a key
    this.installedTab = "yours";
    // Made here, since Herdr allows making a text box only outside render.
    this.installedSearch = InputState.new({ placeholder: "Search mods" });
    this.installedSearch.on("change", (_e, cx) => cx.notify());
    this.loaded = false;
    this.closed = false; // set when the dialog closes or Herdr tears the view down; ends the watch loop
    this.loading = false; // a load is running
    this.loadAgain = false; // a load was asked for while one ran
    this.loadAway = false; // a change came while the window was inactive
    this.section = null;
    this.inputs = {}; // "mod:key" → { state, focused }
    this.fileInputs = {}; // "mod:key" → [{ state, focused, shown }]
    this.fileDrafts = {}; // "mod:key" → [{ id, state, focused }]
    this.nextDraftId = 0;
    this.unticked = new Set();
    this.notes = {}; // "mod:key" → why the typed value wasn't saved
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.menuFocus = cx.focus_handle();
    this.triggerFocus = cx.focus_handle();
    this.openMenu = null; // the dropdown that's open
    this.menuIndex = 0;
    this.rec = null; // the shortcut being recorded: { id, mod, field, held, captured }
    // herdr-app check runs init too: start no process, watch or write while checking.
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const c = String(await nextCommand()).replace(/^awsome-config[.]/, "");
        const m = /^cap:(.+)$/.exec(c);
        if (!m) continue;
        if (this.rec) {
          this.rec.captured = m[1];
          this.rec.held = [];
        } else this.passOn(m[1]);
        cx.notify();
      }
    });
    cx.spawn(async (cx) => {
      await this.load();
      cx.notify();
    });
    // Picks up edits made by hand, or by an update, while the dialog is open.
    cx.spawn((cx) => this.watchMods(cx));
  }

  // Reloads when something under the app home's mods folder changes. A watch that ends without a change
  // (released or reclaimed) reloads too, since it may have missed some. Falls back to a poll if no watch starts.
  async watchMods(cx) {
    for (;;) {
      try {
        await watchFolder(`${appHome()}/mods`);
      } catch {
        await new Promise((r) => cx.timer.after(POLL_MS, r));
      }
      if (this.closed) return;
      if (window()?.active === false) {
        if (!this.loadAway) this.waitActive(cx);
        continue;
      }
      if (await this.load()) cx.notify();
    }
  }

  // The window is inactive: check each second and load once it is active again.
  waitActive(cx) {
    this.loadAway = true;
    cx.timer.after(1000, (cx) => {
      if (this.closed) return;
      if (window()?.active === false) return this.waitActive(cx);
      this.loadAway = false;
      // A timer's cx is not valid after an await: the load runs in a task of its own.
      cx.spawn(async (cx) => {
        if (await this.load()) cx.notify();
      });
    });
  }

  // The copies live under the app home: a mod writes only there.
  keptFolder() {
    return `${appHome()}/data/awsome-config`;
  }

  // Copies the kept folder of earlier versions (~/.config/herdr-mods/awsome-config) into keptFolder(),
  // once, and only while keptFolder() has no copies yet. The old folder is read and never changed.
  migrateKept() {
    if (!migration) migration = this.copyOldKept();
    return migration;
  }

  async copyOldKept() {
    const dir = this.keptFolder();
    const old = `${home()}/.config/herdr-mods/awsome-config`;
    const jsonIn = async (folder) => (await readdir(folder).catch(() => [])).filter((n) => n.endsWith(".json"));
    if ((await jsonIn(dir)).length) return;
    const names = await jsonIn(old);
    if (!names.length) return;
    await mkdir(dir, { recursive: true });
    for (const name of names) {
      const text = await readTextFile(`${old}/${name}`);
      if (text !== null) await writeTextFile(`${dir}/${name}`, text, null);
    }
  }

  // Every installed mod with settings: described by its mod.schema.json, or set in its mod.json. Returns whether anything changed.
  // One load at a time: a call made while one runs makes it run once more when it ends.
  async load() {
    if (this.loading) {
      this.loadAgain = true;
      return false;
    }
    this.loading = true;
    try {
      if (!checking()) await this.migrateKept().catch(() => {});
      let changed = false;
      do {
        this.loadAgain = false;
        changed = (await this.scan()) || changed;
      } while (this.loadAgain);
      return changed;
    } finally {
      this.loading = false;
    }
  }

  async scanMod(name) {
    const path = `${appHome()}/mods/${name}/mod.json`;
    const keptPath = `${this.keptFolder()}/${name}.json`;
    const [raw, schemaRaw, keptRaw] = await Promise.all([
      readTextFile(path),
      readTextFile(`${appHome()}/mods/${name}/mod.schema.json`),
      readTextFile(keptPath),
    ]);
    if (raw === null) return { entry: { name, manifest: null, missing: true }, mod: null };
    let manifest = null;
    let error = null;
    try {
      manifest = JSON.parse(raw);
    } catch (e) {
      error = `mod.json isn't valid JSON, so nothing here can be changed until it's fixed: ${e.message}`;
    }
    const entry = { name, manifest };
    let schema = null;
    try {
      schema = JSON.parse(schemaRaw ?? "null");
    } catch {}
    const fields = fieldsOf(schema, manifest?.settings, window()?.platform);
    if (manifest && !fields.length) return { entry, mod: null };
    if (!manifest && !schema?.properties?.settings && !/"settings"/.test(raw)) return { entry, mod: null };
    let kept = null;
    try {
      kept = keptRaw ? JSON.parse(keptRaw) : null;
    } catch {}
    const mod = { name, path, raw, manifest, schema, fields, error, keptPath, keptRaw, kept, lost: {} };
    if (manifest) {
      mod.lost = lostValues(kept, fields, manifest);
      // Nothing lost: the copy follows the file, including edits made by hand.
      if (!Object.keys(mod.lost).length) await this.keep(mod);
    }
    return { entry, mod };
  }

  async scan() {
    const { program, args } = pickListMods(`${appHome()}/mods`, window()?.platform);
    const listing = await exec(program, args, { timeout: 10000 });
    const names = listing.stdout
      .split("\n")
      .map((n) => n.replace(/\/$/, ""))
      .filter(Boolean);
    const [scanned, installedRaw, keys] = await Promise.all([
      Promise.all(names.map((name) => this.scanMod(name))),
      this.readJson(`${appHome()}/installed.json`),
      this.readJson(`${appHome()}/keys.json`),
    ]);
    const entries = scanned.map((s) => s.entry);
    const mods = scanned
      .map((s) => s.mod)
      .filter(Boolean)
      .sort((a, b) => this.titleOf(a).localeCompare(this.titleOf(b)));
    const installed = installedRows(entries, shippedMods(installedRaw));
    const shown = layout();
    const shape = (list, rows, k, l) => JSON.stringify([list.map((m) => [m.name, m.raw, m.keptRaw]), rows, k, l]);
    const before = shape(this.mods, this.installed, this.keys, this.layout);
    this.mods = mods;
    this.installed = installed;
    this.keys = keys;
    this.layout = shown;
    this.loaded = true;
    if (this.section !== INSTALLED && !mods.some((m) => m.name === this.section)) this.section = mods[0]?.name ?? INSTALLED;
    this.makeInputs();
    await this.ensureCapture().catch(() => {});
    return before !== shape(mods, installed, keys, shown);
  }

  // CAPTURE lists every key bound in another section, so recording receives it.
  async ensureCapture() {
    const path = `${appHome()}/keys.json`;
    const raw = await readTextFile(path);
    if (raw === null) return;
    let k;
    try {
      k = JSON.parse(raw);
    } catch {
      return;
    }
    if (!isPlainObject(k)) return;
    const want = {};
    for (const [section, binds] of Object.entries(k)) {
      if (section === CAPTURE || !isPlainObject(binds)) continue;
      for (const key of Object.keys(binds)) if (key !== RESERVED) want[key] = `awsome-config.cap:${key}`;
    }
    const sorted = Object.fromEntries(
      Object.keys(want)
        .sort()
        .map((key) => [key, want[key]]),
    );
    if (JSON.stringify(k[CAPTURE] ?? {}) === JSON.stringify(sorted)) return;
    k[CAPTURE] = sorted;
    await writeTextFile(path, `${JSON.stringify(k, null, 2)}\n`, raw);
  }

  // A JSON file, or null when it's missing or unreadable.
  async readJson(path) {
    try {
      return JSON.parse((await readTextFile(path)) ?? "null");
    } catch {
      return null;
    }
  }

  titleOf(mod) {
    return modTitle(mod.name, mod.manifest);
  }

  // Closes the dialog. (Not close(): that name is Herdr's cleanup hook, below.)
  dismiss() {
    this.closed = true;
    const overlay = props()?.overlay;
    if (overlay) closeOverlay(overlay);
  }

  // Herdr's cleanup hook, run once at teardown: only ends the watch loop.
  close(_cx) {
    this.closed = true;
  }

  // The pages on the left, as sidebar rows; the current one has the indicator bar (docs/REQUIREMENTS.md 2.3).
  nav(t) {
    return v_flex()
      .flex_none()
      .w(S.navWidth)
      .h_full()
      .p(S.navInset)
      .gap(S.navGap)
      .bg(t.chrome)
      .border_r(1)
      .border_color(t.border)
      .child(h_flex().h(S.navLabel).flex_none().px(8).items_center().text_size(S.sectionTitle).font_medium().text_color(t.muted).child("Mods"))
      .child(
        div()
          .id("bc-nav")
          .flex_1()
          .min_h(0)
          .overflow_y_scroll()
          .child(
            v_flex()
              .gap(S.navGap)
              .children(this.mods.map((mod) => this.navItem(t, mod.name, this.titleOf(mod), mod.error || Object.keys(mod.lost).length > 0))),
          ),
      )
      .child(this.navItem(t, INSTALLED, "Installed mods", false, "package"))
      .child(
        this.navItem(t, "herdr", "Herdr settings", false, "gear-six", () => {
          this.dismiss();
          run("app.settings");
        }),
      );
  }

  // One row on the left: a mod's page, the Installed page, or (with act) an action.
  navItem(t, section, label, attention, icon = null, act = null) {
    const on = !act && section === this.section;
    return h_flex()
      .id(section === INSTALLED ? "bc-s-installed" : `bc-s-${section}`)
      .relative()
      .flex_none()
      .h(S.navRow)
      .px(8)
      .gap(8)
      .items_center()
      .rounded(8)
      .cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => {
        if (act) return act();
        this.section = section;
        this.handle.focus();
        cx.notify();
      })
      .when(Boolean(icon), (el) => el.child(svg(UI(icon)).size(S.icon).flex_none().text_color(t.muted)))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(13)
          .text_color(on ? t.foreground : t.muted)
          .child(label),
      )
      .when(Boolean(attention), (el) => el.child(div().size(S.changedDot).rounded_full().bg(t.blocked)))
      .when(on, (el) =>
        el.child(
          div()
            .absolute()
            .left(0)
            .top((S.navRow - 24) / 2)
            .w(4)
            .h(24)
            .rounded(6)
            .bg(t.accent),
        ),
      );
  }

  render(_cx) {
    const t = theme();
    const mod = this.mods.find((m) => m.name === this.section);
    return (
      h_flex()
        .id("awsome-config")
        .track_focus(this.handle)
        .size_full()
        .min_h(0)
        .items_start()
        .bg(t.popover)
        .on_key_down((e, cx) => {
          if (this.rec) {
            cx.stop_propagation();
            const bare = !keyParts(e.keystroke).some((p) => MODIFIERS.includes(p));
            if (bare && e.key === "escape") return this.stopRecording(cx);
            if (bare && e.key === "enter") return this.saveRecording(cx);
            if (MODIFIERS.includes(e.key)) return cx.notify();
            this.rec.captured = e.keystroke;
            this.rec.held = [];
            return cx.notify();
          }
          if (e.key !== "escape") return;
          cx.stop_propagation();
          this.dismiss();
        })
        .on_modifiers_changed((e, cx) => {
          if (!this.rec || this.rec.captured) return;
          const m = e.modifiers ?? {};
          this.rec.held = [m.control && "ctrl", m.alt && "alt", m.shift && "shift", m.platform && "cmd"].filter(Boolean);
          cx.notify();
        })
        // A click anywhere else cancels recording, the way back with the mouse.
        .on_mouse_down("left", (_e, cx) => {
          if (this.rec) this.stopRecording(cx);
        })
        .child(this.nav(t))
        .child(
          div()
            .relative()
            .flex_1()
            .min_w(0)
            .h_full()
            .child(
              div()
                .id("bc-body")
                .size_full()
                .overflow_y_scroll()
                .child(
                  div()
                    .px(S.pagePadX)
                    .pt(S.pagePadY)
                    .pb(24)
                    .child(this.loaded ? this.page(t, mod) : div().text_size(13).text_color(t.dim).child("Loading…")),
                ),
            )
            .child(Scrollbar.vertical("bc-body").mode("always").absolute().inset_0()),
        )
    );
  }
}

Object.assign(AwsomeConfig.prototype, recorderMethods, widgetMethods, dropdownMethods, changesMethods, settingsMethods, editorMethods, installedMethods);

export default AwsomeConfig;
