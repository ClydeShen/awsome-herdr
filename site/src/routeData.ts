import { defineRouteMiddleware } from "@astrojs/starlight/route-data";

const ORIGIN = "https://clydeshen.github.io";
const author = { "@type": "Person", name: "Clyde Shen", url: "https://github.com/ClydeShen" };

// Adds TechArticle and BreadcrumbList JSON-LD to every docs page.
export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
  const { entry, head, lastUpdated } = route;
  const url = new URL(context.url.pathname, ORIGIN).href;
  const crumbs = [{ name: "awsome-herdr", url: `${ORIGIN}/awsome-herdr/` }, { name: "Docs", url: `${ORIGIN}/awsome-herdr/docs/` }];
  if (!/\/docs\/$/.test(context.url.pathname)) crumbs.push({ name: entry.data.title, url });
  const graph = [
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: entry.data.title,
      description: entry.data.description,
      url,
      inLanguage: "en",
      author,
      publisher: author,
      ...(lastUpdated ? { dateModified: lastUpdated.toISOString() } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
    },
  ];
  for (const g of graph) head.push({ tag: "script", attrs: { type: "application/ld+json" }, content: JSON.stringify(g) });
});
