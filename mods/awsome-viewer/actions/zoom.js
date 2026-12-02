import { focused, layout, run, setShared, shared } from "herdr";

const ZOOM = "awsome-viewer.zoom";
const SLOT_NODE = "preview";

const node = (id) => {
  const find = (n) => (n?.id === id ? n : (n?.children ?? []).map(find).find(Boolean));
  return find(layout());
};

export const zoomState = () => shared(ZOOM) ?? null;

export function zoomIn() {
  const panel = node("panel");
  const panelShown = Boolean(panel && !panel.hidden);
  const at = focused();
  setShared(ZOOM, { panel: panelShown, tab: at?.tab ?? null, pane: at?.pane ?? null });
  run("layout.hide", { id: "main" });
  if (panelShown) run("layout.hide", { id: "panel" });
}

export function zoomOut() {
  const state = zoomState();
  if (!state) return;
  setShared(ZOOM, null);
  run("layout.show", { id: "main" });
  if (state.panel) run("layout.show", { id: "panel" });
}

export function zoomStillFits(slotShown) {
  const state = zoomState();
  if (!state) return;
  const at = focused();
  if (!slotShown || at?.tab !== state.tab || at?.pane !== state.pane) zoomOut();
}

export function hideSlot() {
  zoomOut();
  run("layout.hide", { id: SLOT_NODE });
}
