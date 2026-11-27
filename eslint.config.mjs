// Catches what `herdr-app check` cannot: a name used but never defined or imported (it only throws
// when that line runs, e.g. a tooltip). The globals are the ones Herdr's runtime declares
// (gpui-kit.d.ts); there is no setTimeout, document, URL or performance.
export default [
  { ignores: ["**/gpui-kit.d.ts", "**/.cache/**", "**/node_modules/**"] },
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      globals: { console: "readonly", fetch: "readonly", process: "readonly", window: "readonly", localStorage: "readonly", sessionStorage: "readonly", globalThis: "readonly" },
    },
    rules: { "no-undef": "error" },
  },
  // Node tests run in Node, not in Herdr.
  { files: ["tests/**/*.mjs", "scripts/**/*.mjs"], languageOptions: { globals: { console: "readonly", process: "readonly" } } },
];
