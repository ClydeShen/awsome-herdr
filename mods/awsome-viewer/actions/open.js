// Opening a file in the centre: one shared tab per space for browsing, and tabs you keep.
// Every viewer has an ID in a shared registry, because a copy of a mod can't name its own
// tab: it records the tab it was opened in, and the sidebar and menus act through that.
import { panes, run, shared, setShared, spaces } from "herdr";
import { baseName } from "../files/model.js";
import { closeSlotForSpace, patchSlotForSpace } from "../files/slot.js";
import { hideSlot } from "./zoom.js";

const VIEWERS = "awsome-viewer.viewers";
// Requests from other mods, one entry per requester: { "<mod>": { kind, ..., n } } (docs/REQUIREMENTS.md 4.0).
export const REQUESTS = "awsome-viewer.requests";
export const OPENING_MS = 1500;
export const PRUNE_AFTER_MS = 15000;

export const viewerEntries = () => shared(VIEWERS) ?? {};

export const openMethods = {
  setViewer(id, change) {
    if (this.slot) {
      const space = spaces().find((s) => s.active)?.id ?? null;
      setShared("awsome-viewer.slot", patchSlotForSpace(shared("awsome-viewer.slot"), space, change));
      return;
    }
    const entries = viewerEntries();
    setShared(VIEWERS, { ...entries, [id]: { ...entries[id], ...change } });
  },

  tabIsLive(tab) {
    return panes().some((p) => p.tab === tab && p.mod === "awsome-viewer");
  },

  viewerIsLive(entry) {
    return entry.tab ? this.tabIsLive(entry.tab) : Date.now() - (entry.at ?? 0) < OPENING_MS;
  },

  // Which space each tab is in, from one look at the spaces.
  tabSpaces() {
    return new Map(spaces().flatMap((s) => (s.tabs ?? []).map((t) => [t.id, s.id])));
  },

  // Whether a viewer's recorded tab is listed in another space. Focus can sit in another
  // space while a viewer opens, and a click selecting that tab would make Herdr switch
  // spaces, so it isn't the viewer's: the viewer looks for its own, and that tab's own viewer
  // can claim it. Only a tab listed elsewhere counts: one not listed yet, as while tabs come
  // back after a restart, is left alone.
  wrongTab(entry, where = this.tabSpaces()) {
    return Boolean(entry.tab) && (where.get(entry.tab) ?? entry.space) !== entry.space;
  },

  liveViewers(space) {
    const where = this.tabSpaces();
    return Object.entries(viewerEntries()).filter(([, entry]) => entry.space === space && this.viewerIsLive(entry) && !this.wrongTab(entry, where));
  },

  // Tabs that have closed take their entries with them. Not at first: after a restart the
  // tabs come back a moment after this runs, and would lose their place in the registry,
  // so a click would open a file again that's already open.
  pruneViewers() {
    if (Date.now() - this.startedAt < PRUNE_AFTER_MS) return;
    const entries = viewerEntries();
    const live = Object.entries(entries).filter(([, entry]) => this.viewerIsLive(entry));
    if (live.length !== Object.keys(entries).length) setShared(VIEWERS, Object.fromEntries(live));
  },

  newViewer(file, space, preview, extra = {}) {
    const id = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    // Tabs that aren't this one, so it can tell its own when it opens.
    const others = panes()
      .filter((p) => p.mod === "awsome-viewer")
      .map((p) => p.tab);
    this.setViewer(id, { space, file, preview, tab: null, others, at: Date.now(), ...extra });
    run("tab.new", {
      space,
      name: baseName(file.path),
      mod: "awsome-viewer",
      props: { mode: "viewer", viewer: id, space, file },
    });
    return id;
  },

  // A click: already open goes to that tab, otherwise it's shown in the shared one.
  openFile(file, cx) {
    const space = spaces().find((s) => s.active)?.id;
    if (!space) return;
    const viewers = this.liveViewers(space);
    const open = viewers.find(([, entry]) => entry.file?.path === file.path);
    if (open) {
      if (open[1].tab) run("tab.select", { id: open[1].tab });
    } else {
      const shared_ = viewers.find(([, entry]) => entry.preview);
      if (shared_) {
        const [id, entry] = shared_;
        this.setViewer(id, { file });
        if (entry.tab) {
          run("tab.rename", { id: entry.tab, name: baseName(file.path) });
          run("tab.select", { id: entry.tab });
        }
      } else this.newViewer(file, space, true);
    }
    cx?.notify();
  },

  // From the menu: always a tab of its own.
  openInNewTab(file, cx) {
    const space = spaces().find((s) => s.active)?.id;
    if (!space) return;
    const open = this.liveViewers(space).find(([, entry]) => entry.file?.path === file.path);
    if (open) {
      this.setViewer(open[0], { preview: false });
      if (open[1].tab) run("tab.select", { id: open[1].tab });
    } else this.newViewer(file, space, false);
    cx?.notify();
  },

  // The preview column's Open in tab: the tab takes the file over and the column closes, the way
  // VS Code's preview editor becomes a kept one in place, so the file isn't on screen twice.
  promoteToTab(file, cx) {
    const space = spaces().find((s) => s.active)?.id;
    const open = space && this.liveViewers(space).find(([, entry]) => entry.file?.path === file.path);
    // Unsaved edits go along into a new tab, unasked (docs/REQUIREMENTS.md section 4.8).
    if (space && !open && this.dirty()) {
      cx.spawn(async () => {
        await this.handOverEdits();
        this.newViewer(file, space, false, { carry: true });
        setShared("awsome-viewer.slot", closeSlotForSpace(shared("awsome-viewer.slot"), space));
        this.slotPending = { want: false, until: Date.now() + 1000 };
        hideSlot();
      });
      return;
    }
    this.openInNewTab(file, cx);
    setShared("awsome-viewer.slot", closeSlotForSpace(shared("awsome-viewer.slot"), space));
    this.slotPending = { want: false, until: Date.now() + 1000 };
    hideSlot();
  },
};
