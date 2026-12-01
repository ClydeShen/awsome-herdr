// Pure per-space memory for the layout's preview slot (docs/REQUIREMENTS.md §4.4a).
// Nothing here imports Herdr or gpui-*, so node can test every transition directly.

export function normalizeSlot(raw) {
  const base = raw && typeof raw === "object" ? raw : {};
  const bySpace = base.bySpace && typeof base.bySpace === "object" ? { ...base.bySpace } : {};
  if (!base.bySpace && base.space && base.file) {
    bySpace[base.space] = {
      open: true,
      file: base.file,
      goto: base.goto ?? null,
      markdown: base.markdown,
      silentDraft: Boolean(base.silentDraft),
    };
  }
  return {
    space: base.space ?? null,
    file: base.file ?? null,
    n: base.n ?? 0,
    goto: base.goto ?? null,
    markdown: base.markdown,
    silentDraft: Boolean(base.silentDraft),
    bySpace,
  };
}

export function slotForSpace(raw, spaceId) {
  if (!spaceId) return null;
  return normalizeSlot(raw).bySpace[spaceId] ?? null;
}

export function openSlotForSpace(raw, { space, file, n, goto = null }) {
  const slot = normalizeSlot(raw);
  const entry = { open: true, file, goto, markdown: undefined, silentDraft: false };
  return {
    ...slot,
    space,
    file,
    n: n ?? slot.n ?? 0,
    goto,
    markdown: undefined,
    silentDraft: false,
    bySpace: space ? { ...slot.bySpace, [space]: entry } : slot.bySpace,
  };
}

export function patchSlotForSpace(raw, spaceId, change) {
  const slot = normalizeSlot(raw);
  if (!spaceId) return slot;
  const prev = slot.bySpace[spaceId];
  const nextEntry = prev ? { ...prev, ...change } : { open: Boolean(change?.file), ...change };
  const next = {
    ...slot,
    bySpace: { ...slot.bySpace, [spaceId]: nextEntry },
  };
  if (slot.space === spaceId) Object.assign(next, change);
  return next;
}

export function closeSlotForSpace(raw, spaceId) {
  const slot = normalizeSlot(raw);
  if (!spaceId) return slot;
  const prev = slot.bySpace[spaceId];
  const bySpace = prev ? { ...slot.bySpace, [spaceId]: { ...prev, open: false, goto: null } } : slot.bySpace;
  return {
    ...slot,
    file: slot.space === spaceId ? null : slot.file,
    goto: slot.space === spaceId ? null : slot.goto,
    bySpace,
  };
}

export function switchSlotSpace(raw, activeSpaceId) {
  const slot = normalizeSlot(raw);
  const entry = activeSpaceId ? (slot.bySpace[activeSpaceId] ?? null) : null;
  const wantOpen = Boolean(entry?.open && entry?.file);
  const next = {
    ...slot,
    space: activeSpaceId ?? null,
    file: wantOpen ? entry.file : null,
    goto: wantOpen ? (entry.goto ?? null) : null,
    markdown: wantOpen ? entry.markdown : undefined,
    silentDraft: wantOpen ? Boolean(entry.silentDraft) : false,
  };
  return { next, wantOpen };
}

export function reconcileSlotVisibility({ slot, activeSpaceId, nodeHidden, pending, now }) {
  const normalized = normalizeSlot(slot);
  if (pending && now < pending.until && pending.want === nodeHidden) {
    return { slot: normalized, pending, changed: false };
  }
  const entry = activeSpaceId ? normalized.bySpace[activeSpaceId] : null;
  if (nodeHidden && entry?.open) {
    return { slot: closeSlotForSpace(normalized, activeSpaceId), pending: null, changed: true };
  }
  return { slot: normalized, pending: null, changed: false };
}
