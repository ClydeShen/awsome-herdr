// Prefixes a root-relative path with the site base (/awsome-herdr).
export const u = (path: string) => import.meta.env.BASE_URL.replace(/\/$/, "") + path;
export const origin = "https://clydeshen.github.io";
