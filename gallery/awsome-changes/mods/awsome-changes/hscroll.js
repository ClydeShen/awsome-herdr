export const HSCROLL_BAR_HEIGHT = 12;
export const HSCROLL_TRACK_PAD = 4;
export const HSCROLL_MIN_THUMB = 28;
export const MAX_MEASURE_COLUMNS = 4000;

function isWideCodePoint(code) {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe6f) ||
    (code >= 0xff01 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6)
  );
}

export function visualLength(text, tabSize = 4) {
  if (!text) return 0;
  let cols = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 9) {
      const step = tabSize - (cols % tabSize);
      cols += step;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      i++;
      cols += 2;
    } else {
      cols += isWideCodePoint(code) ? 2 : 1;
    }
    if (cols >= MAX_MEASURE_COLUMNS) return MAX_MEASURE_COLUMNS;
  }
  return cols;
}

export function maxVisualLength(lines, tabSize = 4) {
  let max = 0;
  for (const line of lines) {
    const len = visualLength(line, tabSize);
    if (len > max) max = len;
    if (max >= MAX_MEASURE_COLUMNS) return MAX_MEASURE_COLUMNS;
  }
  return max;
}

export function contentWidth(maxCols, charPx, padRight = 24) {
  return Math.ceil(maxCols * charPx) + padRight;
}

export function maxScrollOffset(contentW, viewportW) {
  return Math.max(0, Math.ceil(contentW - viewportW));
}

export function clampScrollOffset(offset, maxOffset) {
  return Math.max(0, Math.min(maxOffset, offset));
}

export function wheelHorizontalDelta(event) {
  return event?.delta?.x || (event?.modifiers?.shift ? event?.delta?.y : 0) || 0;
}

export function applyWheelHorizontal(offset, delta, maxOffset) {
  return clampScrollOffset(offset - delta, maxOffset);
}

export function thumbMetrics({ offset, contentW, viewportW, trackW, minThumb = HSCROLL_MIN_THUMB }) {
  if (viewportW <= 0 || trackW <= 0 || contentW <= viewportW) return null;
  const innerW = Math.max(0, trackW - HSCROLL_TRACK_PAD * 2);
  if (innerW <= 0) return null;
  const thumbW = Math.min(innerW, Math.max(minThumb, Math.round((viewportW / contentW) * innerW)));
  const maxThumbX = Math.max(0, innerW - thumbW);
  const maxOffset = maxScrollOffset(contentW, viewportW);
  const thumbX = maxOffset > 0 ? Math.round((clampScrollOffset(offset, maxOffset) / maxOffset) * maxThumbX) : 0;
  return { thumbW, thumbX, maxThumbX, maxOffset, innerW };
}

export function offsetFromThumbDrag(startOffset, dx, maxThumbX, maxOffset) {
  if (maxThumbX <= 0 || maxOffset <= 0) return 0;
  return clampScrollOffset(startOffset + (dx / maxThumbX) * maxOffset, maxOffset);
}

export function offsetFromTrackClick(localX, metrics) {
  if (!metrics || metrics.maxThumbX <= 0 || metrics.maxOffset <= 0) return 0;
  const targetThumbX = Math.max(0, Math.min(metrics.maxThumbX, localX - HSCROLL_TRACK_PAD - metrics.thumbW / 2));
  return clampScrollOffset((targetThumbX / metrics.maxThumbX) * metrics.maxOffset, metrics.maxOffset);
}
