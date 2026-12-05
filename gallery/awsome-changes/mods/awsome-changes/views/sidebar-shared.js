const MONO_13 = 7.8;
export const MONO_11 = 6.6;
export const capital = (word) => (word ? word[0].toUpperCase() + word.slice(1) : "");
export function tipFor(parts) {
  const text = parts.filter(Boolean).join(" · ");
  return text || null;
}

export function cutOff(name, dir, room, nameMax = 220) {
  const nameWidth = name.length * MONO_13;
  if (nameWidth > Math.min(nameMax, room)) return true;
  return Boolean(dir) && nameWidth + 4 + dir.length * MONO_11 > room;
}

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
