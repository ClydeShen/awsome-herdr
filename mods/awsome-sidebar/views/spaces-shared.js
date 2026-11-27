// Constants the spaces views share: the sort order and the avatar colors (spaces.js and the mixins it applies).
import { shared } from "herdr";

// How the spaces list is ordered, picked from the menu beside New space and kept in shared
// state like the agents' sort. Manual is Herdr's own order, the one dragging changes.
export const SPACE_SORTS = [
  { id: "manual", label: "Manual", icon: "grip-vertical" },
  { id: "recent", label: "Recent", icon: "clock" },
  { id: "name", label: "Name", icon: "arrow-down-a-z" },
];
export const spaceSortOf = () => SPACE_SORTS.find((s) => s.id === shared("spaces.sort")) ?? SPACE_SORTS[0];

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
export const AVATAR_COLORS = {
  ansi6: "#22a99a",
  ansi3: "#e3814f",
  ansi4: "#5b8def",
  ansi5: "#8b7cf6",
  ansi2: "#3fae6a",
  ansi1: "#d9649a",
};
