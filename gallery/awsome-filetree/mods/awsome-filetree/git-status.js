export const gitLetter = (code) =>
  /U/.test(code) || code === "AA" || code === "DD"
    ? "U"
    : code.includes("D")
      ? "D"
      : code === "??" || code.includes("A") || code.includes("C")
        ? "A"
        : code.includes("R")
          ? "R"
          : /[MT]/.test(code)
            ? "M"
            : "";

const TOKEN = { M: "ansi3", A: "ansi2", D: "ansi1", R: "ansi6", U: "ansi5" };
export const gitColor = (t, letter) => (letter ? t[TOKEN[letter]] : null);

export const GIT_WORD = { M: "modified", A: "new", D: "deleted", R: "renamed", U: "conflict" };

const WEIGHT = { A: 1, R: 2, M: 2, D: 3, U: 4 };
export const weightier = (a, b) => (!a ? b : !b ? a : WEIGHT[b] > WEIGHT[a] ? b : a);

export const GIT_ORDER = ["A", "M", "R", "D", "U"];

export const gitBucket = (letter) => (letter === "A" ? 0 : letter === "D" ? 2 : 1);
