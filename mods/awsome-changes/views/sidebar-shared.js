// A row's tooltip says only what the row doesn't (docs/REQUIREMENTS.md §2.5, RULES.md L20):
// the status in words (the row shows it by color only), facts the row has no place for, and the
// full path only when the row cuts it off. Nothing left to say: no tooltip.
const MONO_13 = 7.8; // px per character of JetBrains Mono 13 (names)
export const MONO_11 = 6.6; // px per character of JetBrains Mono 11 (folders)
export const capital = (word) => (word ? word[0].toUpperCase() + word.slice(1) : "");
export function tipFor(parts) {
  const text = parts.filter(Boolean).join(" · ");
  return text || null;
}
// Whether a row's name (and its folder, in a flat list) is cut off in `room` pixels.
export function cutOff(name, dir, room, nameMax = 220) {
  const nameWidth = name.length * MONO_13;
  if (nameWidth > Math.min(nameMax, room)) return true;
  return Boolean(dir) && nameWidth + 4 + dir.length * MONO_11 > room;
}

// Compare two rendered-size probe payloads ignoring the timestamp `at`.
export function sameRenderedProbe(prev, next) {
  if (!prev || !next) return false;
  return (
    prev.scope === next.scope &&
    prev.width === next.width &&
    prev.height === next.height &&
    prev.expected?.width === next.expected?.width &&
    prev.expected?.height === next.expected?.height
  );
}
