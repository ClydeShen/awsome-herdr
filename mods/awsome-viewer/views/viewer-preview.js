import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, exec, run, theme, window } from "herdr";
import { baseName, isImage, isMarkdown, REFERENCE, markdownBlocks, parentOf, resolvePath } from "../files/model.js";
import { WHOLE_FILE_LINES, fenceLanguage, syntaxColors } from "../syntax.js";
import { BUSY, pickCopyImage, pickFetchImage, pickRm } from "../files/shell.js";
import { TEXT, IconButton, Markdown, Message, codeFont, codeSize } from "./ui.js";
import { CHAR_WIDTH, rowHeight } from "./viewer-shared.js";

// Copies go in a hidden folder: saving any other file in a mod's folder makes Herdr reload
// the mod, which threw the tree away on every picture opened. The copy itself, and how it's
// named, is in files/shell.js.
const CACHE = "mods/awsome-viewer/.cache";
const extension = (path) => path.split(".").pop().toLowerCase();
const absolute = (copy) => (copy ? `${appHome()}/${copy}` : "");
const COPIED_MS = 1500;

// A short, stable name for a web address, so the same badge is one file in the cache.
const webName = (url) => {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) hash = Math.imul(hash ^ url.charCodeAt(i), 16777619);
  return `web-${(hash >>> 0).toString(16)}`;
};

export const viewerPreviewMethods = {
  // Removes copies this tab made, given as paths under Herdr's folder.
  async dropCopies(copies) {
    if (!copies.length) return true;
    let removed = true;
    for (let i = 0; i < copies.length; i += 32) {
      const { program, args } = pickRm(copies.slice(i, i + 32).map(absolute), window()?.platform);
      const result = await exec(program, args, { timeout: 10000 }).catch(() => null);
      if (result?.code !== 0) removed = false;
    }
    return removed;
  },

  // Herdr only loads images from under its own folder, so the file is shown through a copy
  // in this mod's cache, named for what's in it. The copy it replaces goes once it's in.
  readImage(cx) {
    if (this.closed) return;
    const file = this.file;
    if (file.on || this.imageReading) return;
    if (this.imageFor !== file.path) {
      this.imageFor = file.path;
      this.imageShown = null;
    }
    this.imageReading = file;
    cx.spawn(async (cx) => {
      const { program, args } = pickCopyImage(
        file.path,
        absolute(CACHE),
        this.viewerId,
        extension(file.path),
        absolute(this.imageCopy),
        window()?.platform,
        Boolean(this.imageCopy),
      );
      const result = await exec(program, args, { timeout: 10000 }).catch(() => null);
      const copy = result?.code === 0 ? `${CACHE}/${result.stdout.trim()}` : null;
      if (copy) {
        this.imageCopies ??= new Set();
        this.imageCopies.add(copy);
      }
      if (!this.closed && this.file === file && result?.code !== BUSY) {
        const problem = copy ? null : `This file is no longer available: ${file.path}`;
        if (problem !== this.problem || copy !== this.imageShown) {
          this.problem = problem;
          this.imageShown = copy;
          cx.notify();
        }
      }
      const obsolete = [...(this.imageCopies ?? [])].filter((path) => this.closed || path !== this.imageShown);
      const batch = obsolete.slice(0, 32);
      const deferred = obsolete.slice(32);
      for (const path of batch) {
        const removed = await this.dropCopies([path]);
        this.imageCopies.delete(path);
        if (!removed) {
          if (this.closed) deferred.push(path);
          else this.imageCopies.add(path);
        }
      }
      this.queueCleanup(deferred);
      for (const path of deferred) this.imageCopies.delete(path);
      this.imageCopy = this.imageShown;
      if (this.imageReading === file) this.imageReading = null;
      if (this.closed) this.releaseCacheOwner();
      if (!this.closed && this.file !== file && this.file && isImage(this.file.path)) this.readImage(cx);
    });
  },

  // Another machine's file isn't on this one to load.
  imageView() {
    if (this.file.on) return Message("Images on another machine can't be shown here.");
    if (this.problem) return Message(this.problem);
    if (!this.imageShown) return Message("Loading…");
    return h_flex().id("viewer-image").flex_1().min_h(0).min_w(0).p(16).child(image(this.imageShown).flex_1().min_w(0).h_full());
  },

  // Preview or Code, chosen per tab and kept in the registry, else the setting (source first,
  // as VS Code opens Markdown: docs/REQUIREMENTS.md section 4.8).
  markdownView() {
    return this.viewerEntry()?.markdown ?? this.markdownDefault ?? "code";
  },

  showsPreview() {
    return Boolean(this.file && isMarkdown(this.file.path)) && this.markdownView() === "preview";
  },

  // Split once per version of the file, like the code view's lines.
  previewBlocks() {
    const key = `${this.file.path}\0${this.text}`;
    if (this.blocksOf !== key) {
      this.blocksOf = key;
      this.blocks = markdownBlocks(this.text ?? "", parentOf(this.file.path));
    }
    return this.blocks;
  },

  // Every picture a Markdown file shows, on its own line or in a row.
  markdownSources() {
    return this.previewBlocks().flatMap((block) => (block.type === "image" ? [block] : block.type === "images" ? block.rows.flatMap((row) => row.items) : []));
  },

  // A Markdown file's pictures, copied into the cache the way the image viewer does. One from
  // this computer gets a name of its own for as long as the tab is open, and is checked whenever
  // the file is. The last copy stays on screen until the new one is in: a name shown before its
  // file is there would stay blank, as Herdr doesn't see the hidden folder change. One from the
  // web is downloaded once per tab, and kept for a day under a name of its address, so every
  // tab shares it.
  readMarkdownImages(cx) {
    if (this.closed) return;
    const file = this.file;
    if (!file || !isMarkdown(file.path) || this.text === undefined) return;
    this.markdownCopies ??= new Map();
    this.markdownShown ??= new Map();
    this.markdownCopying ??= new Set();
    this.markdownSlots ??= new Map();
    for (const { path, url } of this.markdownSources()) {
      const key = url ?? path;
      if (!key || this.markdownCopying.has(key) || (path && file.on) || (url && this.markdownShown.has(key))) continue;
      this.markdownCopying.add(key);
      if (url) {
        const base = absolute(`${CACHE}/${webName(url)}`);
        cx.spawn(async (cx) => {
          const { program, args } = pickFetchImage(url, base, window()?.platform);
          const result = await exec(program, args, {}).catch(() => null);
          this.markdownCopying.delete(key);
          const copy = result?.code === 0 ? result.stdout.trim() : "";
          if (copy.startsWith(`${appHome()}/`)) this.markdownCopies.set(key, copy.slice(appHome().length + 1));
          this.markdownShown.set(key, this.markdownCopies.has(key));
          cx.notify();
        });
        continue;
      }
      if (!this.markdownSlots.has(path)) this.markdownSlots.set(path, this.markdownSlots.size + 1);
      const start = `${this.viewerId}-m${this.markdownSlots.get(path)}`;
      this.markdownLocalPending ??= new Set();
      this.markdownLocalPending.add(path);
      cx.spawn(async (cx) => {
        const old = this.markdownCopies.get(path);
        const { program, args } = pickCopyImage(path, absolute(CACHE), start, extension(path), absolute(old), window()?.platform);
        const result = await exec(program, args, { timeout: 10000 }).catch(() => null);
        this.markdownCopying.delete(path);
        this.markdownLocalPending.delete(path);
        if (result?.code === BUSY) return;
        const copy = result?.code === 0 ? `${CACHE}/${result.stdout.trim()}` : null;
        if (copy && this.closed) {
          if (!(await this.dropCopies([copy]))) this.queueCleanup([copy]);
          return;
        }
        if (copy) this.markdownCopies.set(path, copy);
        if (this.markdownShown.get(path) !== Boolean(copy) || copy !== old) {
          this.markdownShown.set(path, Boolean(copy));
          cx.notify();
        }
      });
    }
  },

  // A web link opens in the browser, a link to a file here opens it like a click in the tree,
  // and `#anchor` scrolls to the heading it names. Other schemes do nothing.
  followLink(url, cx) {
    if (/^https?:\/\//i.test(url)) return cx.open_url(url);
    if (url.startsWith("#")) {
      let anchor = url.slice(1);
      try {
        anchor = decodeURIComponent(anchor);
      } catch {}
      const index = this.previewBlocks().findIndex((block) => block.anchor === anchor.toLowerCase());
      if (index >= 0) {
        this.previewScroll?.scroll_to_item(index);
        cx.notify();
      }
      return;
    }
    const file = this.file;
    const path = resolvePath(parentOf(file.path), url);
    if (!path || path === file.path) return;
    const root = path.startsWith(`${file.root}/`) ? file.root : parentOf(path);
    this.openFile({ path, root, on: file.on ?? null }, cx);
  },

  // One picture. In a row (`small`), one that's loading or missing shows its name in small
  // dim text instead of a message, so a row of badges stays a row.
  previewImage(item, id, small = false) {
    const t = theme();
    const name = item.alt || baseName(item.path ?? item.url);
    const note = (text) => (small ? div().flex_none().text_size(TEXT.caption).text_color(t.dim).child(text) : Message(text));
    if (item.path && this.file.on) return note(`${name}: images on another machine can't be shown here.`);
    const key = item.url ?? item.path;
    const shown = this.markdownShown?.get(key);
    if (shown === false) return note(small ? name : `${name} isn't available.`);
    if (!shown) return note(small ? name : "Loading…");
    const picture = image(this.markdownCopies.get(key))
      .flex_none()
      .max_w_full()
      .when(Boolean(item.width), (el) => el.w(item.width))
      .when(Boolean(item.height), (el) => el.h(item.height));
    if (!item.href) return picture;
    return div()
      .id(id)
      .flex_none()
      .cursor_pointer()
      .tooltip(item.href)
      .on_click((_e, cx) => this.followLink(item.href, cx))
      .child(picture);
  },

  // Lines of pictures, a row each: badges side by side, and a bullet where they were a list.
  previewImages(block, i) {
    const t = theme();
    return v_flex()
      .id(`viewer-images-${i}`)
      .w_full()
      .min_w(0)
      .flex_none()
      .gap(6)
      .children(
        block.rows.map((row, r) =>
          h_flex()
            .w_full()
            .min_w(0)
            .flex_wrap()
            .gap(6)
            .items_center()
            .when(row.bullet, (el) => el.child(div().flex_none().w(14).text_color(t.dim).child("•")))
            .children(row.items.map((item, n) => this.previewImage(item, `viewer-image-${i}-${r}-${n}`, true))),
        ),
      );
  },

  // A fenced block, drawn here rather than by TextView: the code font at the terminals' size,
  // the lexer's colours, the language at the top left and a copy button at the top right.
  previewCode(block, i, cx) {
    const t = theme();
    const SYNTAX = syntaxColors(t);
    const lines = block.text.split("\n");
    if (!block.runs && !block.queued) {
      block.queued = true;
      if (lines.length <= WHOLE_FILE_LINES)
        this.colorLater(
          lines,
          fenceLanguage(block.lang),
          {
            live: () => this.blocks?.includes(block),
            done: (runs) => (block.runs = runs),
          },
          cx,
        );
    }
    const blockRuns = block.runs ?? lines.map((line) => [{ text: line, kind: null }]);
    const widest = lines.reduce((n, line) => Math.max(n, line.length), 0);
    const copied = this.copiedCode === i;
    return v_flex()
      .id(`viewer-code-${i}`)
      .w_full()
      .min_w(0)
      .flex_none()
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .child(
        h_flex()
          .h(26)
          .pl(10)
          .pr(2)
          .items_center()
          .justify_between()
          .child(
            div()
              .text_size(TEXT.caption)
              .text_color(t.dim)
              .child(block.lang || " "),
          )
          .child(
            IconButton({
              id: `viewer-code-copy-${i}`,
              icon: copied ? "check" : "copy",
              label: copied ? "Copied" : "Copy code",
              small: true,
              onClick: (cx) => {
                cx.write_to_clipboard(block.text);
                this.copiedCode = i;
                cx.timer.after(COPIED_MS, (cx) => {
                  if (this.copiedCode !== i) return;
                  this.copiedCode = null;
                  cx.notify();
                });
                cx.notify();
              },
            }),
          ),
      )
      .child(
        div()
          .id(`viewer-code-lines-${i}`)
          .w_full()
          .overflow_x_scrollbar()
          .px(10)
          .pb(8)
          .child(
            v_flex()
              .min_w(Math.ceil(widest * CHAR_WIDTH * codeSize()))
              .font_family(codeFont())
              .text_size(codeSize())
              .children(
                blockRuns.map((runs) =>
                  h_flex()
                    .h(rowHeight())
                    .items_center()
                    .whitespace_nowrap()
                    .children(
                      runs.map((run) =>
                        div()
                          .flex_none()
                          .whitespace_nowrap()
                          .text_color(SYNTAX[run.kind] ?? t.foreground)
                          .child(run.text || " "),
                      ),
                    ),
                ),
              ),
          ),
      );
  },

  previewView(cx) {
    // `#anchor` links scroll to their heading's block, a direct child of this list.
    return v_flex()
      .id("viewer-preview")
      .flex_1()
      .min_h(0)
      .min_w(0)
      .overflow_y_scrollbar()
      .when(Boolean(this.previewScroll), (el) => el.track_scroll(this.previewScroll))
      .px(24)
      .py(16)
      .gap(12)
      .children(
        this.previewBlocks().map((block, i) => {
          if (block.type === "image") return this.previewImage(block, `viewer-image-${i}`);
          if (block.type === "images") return this.previewImages(block, i);
          if (block.type === "code") return this.previewCode(block, i, cx);

          const id = `viewer-md-${this.viewerId}-${i}`;
          const markdown = (key, text) => Markdown(key, text).on_link_click((url, cx) => this.followLink(url, cx));
          // shortcut: style leading ATX headings; use native heading styles when TextView exposes them.
          const heading = /^( {0,3}(#{1,6})(?:[ \t]+[^\n]*|(?=\n|$)))(?:\n|$)/.exec(block.text);
          const section = i > 0 && Boolean(heading);
          if (!heading || heading[2].length > 2) return markdown(id, block.text).when(section, (el) => el.mt(12));

          const body = block.text.slice(heading[0].length);
          const lines = body.split("\n").filter((line) => line.trim());
          const references = lines.filter((line) => REFERENCE.test(line));
          return v_flex()
            .when(section, (el) => el.mt(12))
            .gap(10)
            .child(
              div()
                .border_b_1()
                .border_color(theme().border)
                .pb(5)
                .child(markdown(id, [heading[1], "", ...references].join("\n"))),
            )
            .when(lines.length > references.length, (el) => el.child(markdown(`${id}-body`, body)));
        }),
      );
  },
};
