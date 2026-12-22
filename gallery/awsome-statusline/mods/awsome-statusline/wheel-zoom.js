function isAltOnly(event) {
  const mods = event?.modifiers;
  return Boolean(mods?.alt && !mods.control && !mods.platform);
}

function stepLines(state, dy, now) {
  if (now - (state.last ?? 0) < 60) return "hold";
  state.last = now;
  return dy > 0 ? "app.zoom_in" : "app.zoom_out";
}

function stepPixels(state, event, dy, now) {
  const reset = event.touch_phase === "started" || now - (state.at ?? 0) > 250 || dy * (state.acc ?? 0) < 0;
  state.at = now;
  state.acc = (reset ? 0 : (state.acc ?? 0)) + dy;
  if (Math.abs(state.acc) < 40 || now - (state.last ?? 0) < 80) return "hold";
  const dir = Math.sign(state.acc);
  state.acc -= dir * 40;
  state.last = now;
  return dir > 0 ? "app.zoom_in" : "app.zoom_out";
}

export function wheelZoomCommand(state, event, now = Date.now()) {
  if (!isAltOnly(event)) return null;
  if (event.delta_lines?.y) return stepLines(state, event.delta_lines.y, now);
  const dy = event?.delta?.y ?? 0;
  return dy ? stepPixels(state, event, dy, now) : null;
}

export function applyWheelZoom(owner, event, cx, runFn) {
  owner.wheelZoom ??= {};
  const cmd = wheelZoomCommand(owner.wheelZoom, event);
  if (!cmd) return false;
  if (cmd !== "hold") runFn(cmd);
  cx.stop_propagation();
  return true;
}
