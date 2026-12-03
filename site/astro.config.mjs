import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";
import starlightLlmsTxt from "starlight-llms-txt";

const base = "/awsome-herdr";
const mods = ["sidebar", "tabs", "filetree", "icons", "viewer", "changes", "statusline", "menu", "config"];

export default defineConfig({
  site: "https://clydeshen.github.io",
  base,
  trailingSlash: "always",
  build: { format: "directory" },
  integrations: [
    starlight({
      title: "awsome-herdr",
      description: "Nine Herdr mods: file tree, code viewer, Git changes and diff review, and live agent states.",
      logo: {
        light: "./src/assets/logo-light.svg",
        dark: "./src/assets/logo-dark.svg",
        alt: "awsome-herdr",
      },
      favicon: "/favicon.svg",
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/ClydeShen/awsome-herdr" }],
      lastUpdated: true,
      disable404Route: true,
      customCss: ["./src/styles/docs.css"],
      routeMiddleware: "./src/routeData.ts",
      editLink: { baseUrl: "https://github.com/ClydeShen/awsome-herdr/edit/main/site/" },
      head: [
        { tag: "meta", attrs: { property: "og:image", content: "https://clydeshen.github.io/awsome-herdr/og.png" } },
        { tag: "meta", attrs: { property: "og:image:width", content: "1200" } },
        { tag: "meta", attrs: { property: "og:image:height", content: "630" } },
        { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } },
        { tag: "meta", attrs: { name: "twitter:image", content: "https://clydeshen.github.io/awsome-herdr/og.png" } },
        { tag: "link", attrs: { rel: "icon", href: `${base}/favicon.ico`, sizes: "32x32" } },
        { tag: "link", attrs: { rel: "apple-touch-icon", href: `${base}/apple-touch-icon.png` } },
        { tag: "meta", attrs: { name: "theme-color", content: "#0a0a0a" } },
      ],
      sidebar: [
        { label: "Overview", slug: "docs" },
        { label: "Install", slug: "docs/install" },
        { label: "Mods", items: mods.map((m) => ({ slug: `docs/mods/awsome-${m}` })) },
        { label: "Shortcuts", slug: "docs/shortcuts" },
        { label: "FAQ", slug: "docs/faq" },
      ],
      plugins: [
        starlightLlmsTxt({
          projectName: "awsome-herdr",
          description:
            "awsome-herdr is a set of nine Herdr mods that add a file tree, code viewer, Git changes and diff review, and live agent states next to your terminals.",
        }),
        starlightLinksValidator({
          exclude: [`${base}/`, `${base}/get.sh`, `${base}/get.ps1`, `${base}/llms.txt`, `${base}/llms-full.txt`],
        }),
      ],
    }),
  ],
});
