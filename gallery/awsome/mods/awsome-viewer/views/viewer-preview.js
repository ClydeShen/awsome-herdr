import { unlink } from "fs/promises";
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, exec, theme, window } from "herdr";
import { baseName, diffLineTone, isImage, isMarkdown, REFERENCE, markdownBlocks, parentOf, parseFrontmatterEntries, resolvePath } from "../files/model.js";
import { isMermaidFile, isMermaidLang } from "../files/mermaid.js";
import { WHOLE_FILE_LINES, fenceLanguage, syntaxColors } from "../syntax.js";
import { BUSY, pickCopyImage, pickFetchImage, shellPlatform } from "../files/shell.js";
import { TEXT, IconButton, Markdown, Message, codeFont, codeSize } from "./ui.js";
import { maxVisualLength } from "../hscroll.js";
import { CHAR_WIDTH, rowHeight } from "./viewer-shared.js";

const CACHE = "mods/awsome-viewer/.cache";
const extension = (path) => path.split(".").pop().toLowerCase();
const absolute = (copy) => (copy ? `${appHome()}/${copy}` : "");
const COPIED_MS = 1500;

const webName = (url) => {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) hash = Math.imul(hash ^ url.charCodeAt(i), 16777619);
  return `web-${(hash >>> 0).toString(16)}`;
};

const ALERT_META = {
  note: { label: "Note", tone: "accent" },
  tip: { label: "Tip", tone: "ansi2" },
  important: { label: "Important", tone: "ansi5" },
  warning: { label: "Warning", tone: "ansi3" },
  caution: { label: "Caution", tone: "ansi1" },
};

export const viewerPreviewMethods = {
  async dropCopies(copies) {
    if (!copies.length) return true;
    let removed = true;
    await Promise.all(
      copies.map((copy) =>
        unlink(`${appHome()}/${copy}`).catch((e) => {
          if (e?.code !== "ENOENT") removed = false;
        }),
      ),
    );
    return removed;
  },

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
      try {
        const { program, args } = pickCopyImage(
          file.path,
          absolute(CACHE),
          this.viewerId,
          extension(file.path),
          absolute(this.imageCopy),
          shellPlatform(),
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
      } finally {
        if (this.imageReading === file) this.imageReading = null;
        if (this.closed) this.releaseCacheOwner();
        if (this.fileDirty && !this.closed && window()?.active !== false) this.reloadFile(cx);
        else if (!this.closed && this.file !== file && this.file && isImage(this.file.path)) this.readImage(cx);
      }
    });
  },

  imageView() {
    if (this.file.on) return Message("Images on another machine can't be shown here.");
    if (this.problem) return Message(this.problem);
    if (!this.imageShown) return Message("Loading…");
    return h_flex().id("viewer-image").flex_1().min_h(0).min_w(0).p(16).child(image(this.imageShown).flex_1().min_w(0).h_full());
  },

  markdownView() {
    return this.viewerEntry()?.markdown ?? this.markdownDefault ?? "code";
  },

  showsPreview() {
    return Boolean(this.file && (isMarkdown(this.file.path) || isMermaidFile(this.file.path))) && this.markdownView() === "preview";
  },

  previewBlocks() {
    if (isMermaidFile(this.file.path)) return [{ type: "code", lang: "mermaid", text: this.text ?? "" }];
    const key = `${this.file.path}\0${this.text}`;
    if (this.blocksOf !== key) {
      this.blocksOf = key;
      this.blocks = markdownBlocks(this.text ?? "", parentOf(this.file.path));
    }
    return this.blocks;
  },

  markdownSources() {
    return this.previewBlocks().flatMap((block) => (block.type === "image" ? [block] : block.type === "images" ? block.rows.flatMap((row) => row.items) : []));
  },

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
          const { program, args } = pickFetchImage(url, base, shellPlatform());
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
        const { program, args } = pickCopyImage(path, absolute(CACHE), start, extension(path), absolute(old), shellPlatform());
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

  followLink(url, cx) {
    if (/^https?:\/\//i.test(url)) return cx.open_url(url);
    if (url.startsWith("#")) {
      let anchor = url.slice(1);
      try {
        anchor = decodeURIComponent(anchor);
      } catch {}
      const blocks = this.previewBlocks();
      if (anchor.startsWith("fn-")) {
        this.activeFootnote = anchor.slice(3);
        const fnIndex = blocks.findIndex((b) => b.type === "footnotes");
        if (fnIndex >= 0) this.previewScroll?.scroll_to_item(fnIndex);
        cx.notify();
        return;
      }
      const index = blocks.findIndex((block) => block.anchor === anchor.toLowerCase());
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

  previewFrontmatter(block, entries, i, cx) {
    const t = theme();
    const id = `viewer-fm-${this.viewerId}-${i}`;
    this.frontmatterModes ??= new Map();
    const rawMode = this.frontmatterModes.get(i) === "yaml";
    if (rawMode) {
      return v_flex()
        .id(id)
        .w_full()
        .gap(4)
        .child(
          h_flex()
            .justify_end()
            .child(
              div()
                .id(`${id}-toggle`)
                .px(6)
                .py(2)
                .rounded(4)
                .cursor_pointer()
                .text_size(TEXT.caption)
                .text_color(t.dim)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .on_click((_e, cx) => {
                  this.frontmatterModes.set(i, "table");
                  cx.notify();
                })
                .child("Table"),
            ),
        )
        .child(this.previewCode(block, i, cx));
    }
    return v_flex()
      .id(id)
      .w_full()
      .min_w(0)
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .bg(t.surface)
      .overflow_hidden()
      .child(
        h_flex()
          .h(26)
          .px(10)
          .items_center()
          .justify_between()
          .bg(t.raised)
          .child(div().text_size(TEXT.caption).text_color(t.dim).child("Metadata"))
          .child(
            div()
              .id(`${id}-toggle`)
              .px(6)
              .py(2)
              .rounded(4)
              .cursor_pointer()
              .text_size(TEXT.caption)
              .text_color(t.dim)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => {
                this.frontmatterModes.set(i, "yaml");
                cx.notify();
              })
              .child("YAML"),
          ),
      )
      .children(
        entries.map((entry) =>
          h_flex()
            .px(10)
            .py(6)
            .gap(12)
            .items_start()
            .border_t_1()
            .border_color(t.border)
            .child(div().w(120).flex_none().text_size(TEXT.small).font_medium().text_color(t.muted).child(entry.key))
            .child(div().flex_1().min_w(0).text_size(TEXT.small).text_color(t.foreground).child(entry.value)),
        ),
      );
  },

  previewCode(block, i, cx) {
    const t = theme();
    const SYNTAX = syntaxColors(t);
    const lines = block.text.split("\n");
    const isDiff =
      String(block.lang ?? "")
        .trim()
        .toLowerCase() === "diff";
    if (!isDiff && !block.runs && !block.queued) {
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
    const blockRuns = isDiff
      ? lines.map((line) => [{ text: line, kind: diffLineTone(line) }])
      : (block.runs ?? lines.map((line) => [{ text: line, kind: null }]));
    const widest = maxVisualLength(lines, this.indent?.amount || 4);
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
          .mode("always")
          .px(10)
          .pb(10)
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
                          .text_color(SYNTAX[run.kind] ?? t[run.kind] ?? t.foreground)
                          .child(run.text || " "),
                      ),
                    ),
                ),
              ),
          ),
      );
  },

  previewTasks(block, i) {
    const t = theme();
    const id = `viewer-tasks-${this.viewerId}-${i}`;
    return v_flex()
      .id(id)
      .w_full()
      .gap(4)
      .children(
        block.items.map((item, idx) =>
          h_flex()
            .pl(item.indent * 16)
            .gap(8)
            .items_start()
            .child(
              h_flex()
                .mt(3)
                .size(14)
                .flex_none()
                .items_center()
                .justify_center()
                .rounded(3)
                .border_1()
                .border_color(item.checked ? t.accent : t.border)
                .when(item.checked, (el) => el.bg(t.accent))
                .when(item.checked, (el) => el.child(div().text_size(10).text_color(t.accent_foreground).child("✓"))),
            )
            .child(
              div()
                .flex_1()
                .min_w(0)
                .child(Markdown(`${id}-${idx}`, item.text).on_link_click((url, cx) => this.followLink(url, cx))),
            ),
        ),
      );
  },

  previewFootnotes(block, i) {
    const t = theme();
    const id = `viewer-footnotes-${this.viewerId}-${i}`;
    return v_flex()
      .id(id)
      .w_full()
      .mt(8)
      .pt(10)
      .gap(6)
      .border_t_1()
      .border_color(t.border)
      .children(
        block.items.map((item) => {
          const active = this.activeFootnote === item.id;
          return h_flex()
            .px(6)
            .py(3)
            .gap(8)
            .items_start()
            .rounded(4)
            .when(active, (el) => el.bg(t.selected))
            .child(div().flex_none().text_size(TEXT.caption).font_semibold().text_color(t.muted).child(`${item.index}.`))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .child(Markdown(`${id}-${item.id}`, item.text).on_link_click((url, cx) => this.followLink(url, cx))),
            )
            .child(
              div()
                .id(`${id}-back-${item.id}`)
                .px(4)
                .rounded(4)
                .cursor_pointer()
                .text_size(TEXT.caption)
                .text_color(t.dim)
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .on_click((_e, cx) => {
                  this.activeFootnote = item.id;
                  this.previewScroll?.scroll_to_item(item.backIndex);
                  cx.notify();
                })
                .child("↩"),
            );
        }),
      );
  },

  previewDetails(block, i) {
    const t = theme();
    this.detailsOpen ??= new Map();
    const open = this.detailsOpen.has(i) ? this.detailsOpen.get(i) : Boolean(block.open);
    const id = `viewer-details-${this.viewerId}-${i}`;
    return v_flex()
      .id(id)
      .w_full()
      .gap(4)
      .child(
        h_flex()
          .id(`${id}-toggle`)
          .px(6)
          .py(4)
          .gap(6)
          .items_center()
          .rounded(4)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            this.detailsOpen.set(i, !open);
            cx.notify();
          })
          .child(
            div()
              .w(12)
              .text_size(TEXT.caption)
              .text_color(t.muted)
              .child(open ? "▾" : "▸"),
          )
          .child(div().text_size(TEXT.body).font_medium().text_color(t.foreground).child(block.summary)),
      )
      .when(open && Boolean(block.text), (el) =>
        el.child(
          div()
            .ml(10)
            .pl(12)
            .py(2)
            .border_l_1()
            .border_color(t.border)
            .child(Markdown(`${id}-body`, block.text).on_link_click((url, cx) => this.followLink(url, cx))),
        ),
      );
  },

  previewAlert(block, i) {
    const t = theme();
    const meta = ALERT_META[block.kind] ?? ALERT_META.note;
    const color = t[meta.tone] ?? t.accent;
    const id = `viewer-alert-${this.viewerId}-${i}`;
    return v_flex()
      .id(id)
      .w_full()
      .pl(12)
      .py(2)
      .gap(6)
      .border_l(3)
      .border_color(color)
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(div().size(6).rounded_full().flex_none().bg(color))
          .child(div().text_size(TEXT.small).font_semibold().text_color(color).child(meta.label)),
      )
      .child(Markdown(`${id}-body`, block.text).on_link_click((url, cx) => this.followLink(url, cx)));
  },

  previewView(cx) {
    return v_flex()
      .id("viewer-preview")
      .flex_1()
      .min_h(0)
      .min_w(0)
      .overflow_y_scrollbar()
      .track_scroll(this.previewScroll)
      .px(24)
      .py(16)
      .gap(12)
      .children(
        this.previewBlocks().map((block, i) => {
          if (block.type === "image") return this.previewImage(block, `viewer-image-${i}`);
          if (block.type === "images") return this.previewImages(block, i);
          if (block.type === "tasks") return this.previewTasks(block, i);
          if (block.type === "footnotes") return this.previewFootnotes(block, i);
          if (block.type === "details") return this.previewDetails(block, i);
          if (block.type === "alert") return this.previewAlert(block, i);
          if (block.type === "code") {
            if (isMermaidLang(block.lang)) return this.previewMermaid(block, i, cx);
            if (i === 0 && block.lang === "yaml") {
              const entries = parseFrontmatterEntries(block.text);
              if (entries.length) return this.previewFrontmatter(block, entries, i, cx);
            }
            return this.previewCode(block, i, cx);
          }

          const id = `viewer-md-${this.viewerId}-${i}`;
          const markdown = (key, text) => Markdown(key, text).on_link_click((url, cx) => this.followLink(url, cx));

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
