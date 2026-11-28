// Requests from other mods (docs/REQUIREMENTS.md §4.0). awsome-menu does not write the groups, looks or
// space colors; it writes its own entry in awsome-sidebar.requests, and this view does the work. follow()
// (render) only queues the new entries; runRequests runs after the frame, and the keys written here are
// this view's own. Mixed into Spaces (spaces.js).
import { spaces, shared, setShared } from "herdr";
import { later } from "./later.js";
import { newRequests } from "./request-queue.js";
import { GROUPS } from "./groups.js";
import { LOOKS, lookKey } from "./spaces-rows.js";

export const REQUESTS = "awsome-sidebar.requests";

export const requestMethods = {
  // Render: queues the requests not handled yet. Nothing is written here.
  queueRequests(cx) {
    const fresh = newRequests(shared(REQUESTS), this.handled, this.startedAt);
    if (!fresh.length) return;
    this.requestQueue.push(...fresh);
    later(this, cx, (cx) => this.runRequests(cx), "requestPending");
  },

  runRequests(cx) {
    const queue = this.requestQueue;
    this.requestQueue = [];
    for (const req of queue) this.handleRequest(req, cx);
  },

  // One request, by its kind (the kinds are listed in docs/REQUIREMENTS.md §4.0).
  handleRequest(req, cx) {
    switch (req.kind) {
      case "join":
        return this.setMembers(this.chosenSpaces(req.spaces), req.group);
      case "newGroup":
        return this.newGroupFor(this.chosenSpaces(req.spaces), cx);
      case "ungroup":
        return this.ungroup(req.group);
      case "fold":
        return this.editGroup(req.group, { folded: req.folded });
      case "rename":
        return this.startRename(req.group, cx);
      case "groupColor":
        return this.recolorGroups(req.groups, req.value);
      case "look":
        return this.applyLook(this.chosenSpaces(req.spaces), req.part, req.value);
      default:
        return undefined;
    }
  },

  // The spaces with these ids, in Herdr's order.
  chosenSpaces(ids) {
    const want = new Set(ids ?? []);
    return spaces().filter((s) => want.has(s.id));
  },

  // A group of its own with all of them in it. Its color is one no group has yet, and its name is
  // asked for in the sidebar, in place (after this write, so the field finds the group).
  newGroupFor(list, cx) {
    const machine = list[0]?.machine ?? null;
    const d = this.groupData();
    const names = Object.keys(shared("awsome-sidebar.hues") ?? {});
    const uses = (c) => d.list.filter((g) => g.color === c).length;
    const color = names.length ? names.reduce((best, c) => (uses(c) < uses(best) ? c : best)) : null;
    const id = `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const of = { ...d.of };
    for (const s of list) of[lookKey(s)] = id;
    setShared(GROUPS, this.tidyGroups({ list: [...d.list, { id, name: "", color, folded: false, machine }], of }));
    later(this, cx, (cx) => this.startRename(id, cx));
  },

  // The color of every chosen group (Appearance on a group's header).
  recolorGroups(ids, value) {
    const d = this.groupData();
    setShared(GROUPS, { ...d, list: d.list.map((g) => (ids.includes(g.id) ? { ...g, color: value } : g)) });
  },

  // The color or icon of every chosen space. Picking the icon the spaces already share takes it away.
  applyLook(list, part, value) {
    const looks = { ...(shared(LOOKS) ?? {}) };
    const sharedIcon = this.iconOf(list);
    const colors = { ...(shared("space.colors") ?? {}) };
    for (const s of list) {
      const k = lookKey(s),
        was = looks[k] ?? {};
      const next = part === "color" ? { ...was, color: value } : { ...was, icon: value === sharedIcon ? null : value };
      if (!next.color && !next.icon) delete looks[k];
      else looks[k] = next;
      if (part === "color" && value) colors[s.id] = value;
    }
    setShared(LOOKS, looks);
    if (part === "color") setShared("space.colors", colors);
  },

  // The icon all these spaces share (null where they differ or have none).
  iconOf(list) {
    const looks = shared(LOOKS) ?? {};
    const all = list.map((s) => looks[lookKey(s)] ?? {});
    return all.length && all.every((l) => (l.icon ?? null) === (all[0].icon ?? null)) ? (all[0].icon ?? null) : null;
  },
};
