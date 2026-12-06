const EMOJI =
  /^(?:[#*0-9]️?⃣|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=️)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))️?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:‍\p{Extended_Pictographic}️?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}‍])/u;

export const leadingEmoji = (name) => EMOJI.exec(name)?.[0];

export const markGlyph = (name) => leadingEmoji(name) ?? [...name][0]?.toUpperCase() ?? "?";

export const nameBesideMark = (name) => {
  const emoji = leadingEmoji(name);
  return emoji ? name.slice(emoji.length).trimStart() : name;
};

export const helpersFolded = (choice, option, forced) => (choice ?? option === "folded") && !forced;

export const sinceOf = (agent, seen) => agent.since ?? seen[agent.address]?.at ?? 0;
export const untimed = (list) => list.filter((a) => a.since == null);
