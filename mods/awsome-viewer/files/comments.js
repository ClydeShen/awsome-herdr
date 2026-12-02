const TOKEN_GROUPS = [
  [
    [
      "js",
      "jsx",
      "mjs",
      "cjs",
      "ts",
      "tsx",
      "mts",
      "cts",
      "c",
      "h",
      "cc",
      "cpp",
      "cxx",
      "hpp",
      "hh",
      "cs",
      "java",
      "go",
      "rs",
      "swift",
      "kt",
      "kts",
      "scala",
      "dart",
      "php",
      "json",
      "jsonc",
      "groovy",
      "fs",
      "less",
      "scss",
    ],
    { line: "//", block: ["/*", "*/"] },
  ],
  [
    [
      "py",
      "sh",
      "bash",
      "zsh",
      "fish",
      "rb",
      "pl",
      "pm",
      "yaml",
      "yml",
      "toml",
      "r",
      "dockerfile",
      "makefile",
      "mk",
      "cmake",
      "properties",
      "conf",
      "jl",
      "ex",
      "exs",
      "nim",
      "coffee",
      "gitignore",
      "gitattributes",
      "editorconfig",
    ],
    { line: "#" },
  ],
  [["ps1"], { line: "#", block: ["<#", "#>"] }],
  [["sql"], { line: "--" }],
  [["lua"], { line: "--", block: ["--[[", "]]"] }],
  [["hs"], { line: "--", block: ["{-", "-}"] }],
  [["ini", "lisp", "el"], { line: ";" }],
  [["clj", "cljs"], { line: ";;" }],
  [["tex", "sty"], { line: "%" }],
  [["vb"], { line: "'" }],
  [["bat", "cmd"], { line: "@REM" }],
  [["html", "htm", "xhtml", "xml", "svg", "vue", "svelte", "md", "markdown"], { block: ["<!--", "-->"] }],
  [["css"], { block: ["/*", "*/"] }],
];

const TABLE = new Map();
for (const [keys, tokens] of TOKEN_GROUPS) {
  for (const key of keys) TABLE.set(key, tokens);
}

export function commentTokens(path) {
  const base = path.replace(/^.*[/\\]/, "").toLowerCase();
  const dot = base.lastIndexOf(".");
  const key = dot === -1 ? base : base.slice(dot + 1);
  return TABLE.has(key) ? TABLE.get(key) : null;
}
