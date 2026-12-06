import { exec } from "herdr";
import { READ } from "./listing.js";
import { EXIT_MARK, firstLine, matcherFor, parseGitGrep, parseRgJson, takeExit } from "./search-parse.js";

const TIMEOUT = 15000;
const HEAD_LINES = 4000;
const NO_ENGINE = "Search outside Git needs ripgrep (rg)";

const globs = (text) =>
  String(text ?? "")
    .split(",")
    .map((g) => g.trim())
    .filter(Boolean);

function rgArgs(o) {
  const args = ["--json", o.matchCase ? "-s" : "-i"];
  if (o.word) args.push("-w");
  if (!o.regex) args.push("-F");
  for (const g of globs(o.include)) args.push("-g", g);
  for (const g of globs(o.exclude)) args.push("-g", `!${g}`);
  args.push("--max-count", String(o.perFile), "--max-columns", "400", "--max-columns-preview");
  if (o.hidden) args.push("--hidden");
  args.push("--", o.query, ".");
  return args;
}

async function runRg(o, t0) {
  const args = rgArgs(o);
  const r = o.sh
    ? await exec("sh", ["-c", `(rg "$@"; echo "${EXIT_MARK}$?") | head -n ${HEAD_LINES}`, "rg-search", ...args], { cwd: o.root, on: o.on, timeout: TIMEOUT })
    : await exec("rg", args, { cwd: o.root, on: o.on, timeout: TIMEOUT });
  const { body, code } = o.sh ? takeExit(r.stdout) : { body: r.stdout, code: r.code };
  const timedOut = Date.now() - t0 >= TIMEOUT - 100;
  if (code === 2) return { files: [], count: 0, truncated: false, error: firstLine(r.stderr), engine: "rg" };
  const parsed = parseRgJson(body, { total: o.total, perFile: o.perFile });

  const partial = o.sh ? code === null : false;
  return { ...parsed, error: null, engine: "rg", truncated: parsed.truncated || partial || timedOut };
}

async function runGit(o, t0) {
  const base = ["grep", "-n", "--column", "-I", "--no-color", "-z"];
  if (!o.matchCase) base.push("-i");
  if (o.word) base.push("-w");
  base.push(o.regex ? "-E" : "-F");
  const specs = [...globs(o.include).map((g) => `:(glob)${g}`), ...globs(o.exclude).map((g) => `:(exclude,glob)${g}`)];
  const tail = ["-e", o.query, "--", ...specs];
  const run = (extra) => exec("git", [...READ, "-c", "core.quotepath=off", ...base, ...extra, ...tail], { cwd: o.root, on: o.on, timeout: TIMEOUT });
  let r = await run(["--max-count", String(o.perFile)]);
  if (r.code === 129) r = await run([]);
  if (r.code === 128) {
    const notRepo = /not a git repository/i.test(r.stderr);
    return { files: [], count: 0, truncated: false, error: notRepo ? NO_ENGINE : firstLine(r.stderr), engine: null };
  }
  if (r.code !== 0 && r.code !== 1) return { files: [], count: 0, truncated: false, error: firstLine(r.stderr), engine: "git grep" };
  const parsed = parseGitGrep(r.stdout, { query: o.query, matchCase: o.matchCase, word: o.word, regex: o.regex, total: o.total, perFile: o.perFile });
  return { ...parsed, error: null, engine: "git grep", truncated: parsed.truncated || Date.now() - t0 >= TIMEOUT - 100 };
}

export async function runSearch(opts) {
  const o = { ...opts, perFile: opts.perFile ?? 20, total: opts.total ?? 500 };
  const empty = (error, engine = null) => ({ files: [], count: 0, truncated: false, error, engine });
  if (!o.query) return empty(null);

  if (o.regex) {
    try {
      matcherFor(o);
    } catch (e) {
      return empty(String(e.message));
    }
  }
  o.sh = Boolean(await o.hasSh);
  const t0 = Date.now();
  if (await o.hasRg) return runRg(o, t0);
  return runGit(o, t0);
}
