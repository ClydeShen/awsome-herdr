module.exports = {
  forbidden: [
    {
      name: "no-cross-mod-import",
      severity: "error",
      from: { path: "^mods/([^/]+)/" },
      to: { path: "^mods/", pathNot: "^mods/$1/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "mods-only-runtime-modules",
      severity: "error",
      from: { path: "^mods/" },
      to: { dependencyTypes: ["npm", "npm-dev", "npm-optional", "npm-peer", "npm-no-pkg", "npm-unknown"] },
    },
    {
      name: "mods-no-node-builtins",
      severity: "error",
      from: { path: "^mods/" },
      to: { dependencyTypes: ["core"], pathNot: "^(path|fs/promises|crypto|os)$" },
    },
    {
      name: "mods-not-to-tests-or-scripts",
      severity: "error",
      from: { path: "^mods/" },
      to: { path: "^(tests|scripts)/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(gpui-kit[.]d[.]ts|/[.]cache/)" },
  },
};
