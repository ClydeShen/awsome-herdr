import { div } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { theme, notify, shared } from "herdr";
import { grouped, stamp, stampFull, timeAgo } from "../git/model.js";
import { gitColor, GIT_WORD } from "../git-status.js";
import { codeFont, FileIcon, PANEL as P, PaneButton, UiIcon } from "./ui.js";
import { TextButton } from "./ui-controls.js";
import { TreeRow } from "./ui-tree.js";
import { RefLabel } from "./ui-history.js";
import { capital, cutOff, tipFor } from "./sidebar-shared.js";

// A commit message is plain text, not Markdown (§4.5b B1): every ASCII punctuation mark is
// escaped, line breaks stay (hard breaks), and web addresses are left as they are so TextView
// links them, as GitHub does. The subject is bold.
const BACKSLASH = String.fromCharCode(92);
function plainMarkdown(text) {
  return text
    .split(/(https?:[/][/][^\s<>]+)/)
    .map((part, i) => (i % 2 ? part : part.replace(/[!-/:-@[-`{-~]/g, (c) => BACKSLASH + c)))
    .join("");
}
// Bodies are usually wrapped at ~72 columns; in a narrower panel that leaves ragged lines, so
// wrapped lines join back into their paragraph. A blank line, a list item and a trailer
// (`Co-authored-by: …`) still start a new line.
const OWN_LINE = /^\s*(?:[-*+]\s|\d+[.)]\s|[A-Za-z][\w-]*:\s)/;
function unwrap(body) {
  const out = [];
  for (const line of body.split("\n")) {
    const last = out.length - 1;
    if (last >= 0 && out[last].trim() && line.trim() && !OWN_LINE.test(line)) out[last] += ` ${line.trim()}`;
    else out.push(line);
  }
  return out;
}
export function messageMarkdown(commit) {
  const subject = `**${plainMarkdown(commit.subject)}**`;
  if (!commit.body) return subject;
  return `${subject}\n\n${unwrap(commit.body).map(plainMarkdown).join("  \n")}`;
}

export const commitDetailsMethods = {
  renderDetailActions(commit) {
    if (commit.stashRef) {
      return h_flex()
        .id("stash-detail-actions")
        .px(P.px)
        .pt(8)
        .gap(6)
        .items_center()
        .child(
          TextButton({
            id: "stash-pop",
            label: "Pop",
            primary: true,
            disabled: Boolean(this.busy),
            onClick: (cx) => this.stashApply(true, commit.stashRef, cx),
          }),
        )
        .child(TextButton({ id: "stash-apply", label: "Apply", disabled: Boolean(this.busy), onClick: (cx) => this.stashApply(false, commit.stashRef, cx) }))
        .child(
          TextButton({ id: "stash-drop", label: "Drop…", disabled: Boolean(this.busy), onClick: () => this.askDropStash(commit.stashRef, commit.subject) }),
        );
    }
    const busy = Boolean(this.busy);
    return h_flex()
      .id("commit-detail-actions")
      .px(P.px)
      .pt(8)
      .gap(6)
      .items_center()
      .child(TextButton({ id: "commit-create-branch", label: "Create branch…", disabled: busy, onClick: (cx) => this.openBranchInput(commit.hash, "", cx) }))
      .child(
        TextButton({
          id: "commit-cherry-pick",
          label: "Cherry pick",
          disabled: busy || Boolean(this.inProgress),
          tip: this.inProgress ? "Finish the current Git operation first" : null,
          onClick: (cx) => this.cherryPickCommit(commit.hash, commit.short, cx),
        }),
      )
      .child(
        TextButton({
          id: "commit-checkout",
          label: "Checkout",
          disabled: busy,
          onClick: (cx) => this.switchTo({ detach: true, ref: commit.hash, name: commit.short }, cx),
        }),
      );
  },

  // A commit's details (§4.5b B1): the message, the author, time, hash and refs, then the files.
  // One scroll region. Two vertical lines: icons at x 10, text at x 30.
  renderCommitBody() {
    const t = theme();
    const commit = this.selectedCommit;
    const url = this.commitUrl(commit);
    const meta = (icon, content, tip) =>
      h_flex()
        .min_h(P.line)
        .px(P.px)
        .gap(P.treeGap)
        .items_center()
        .when(Boolean(tip), (el) => el.tooltip(tip))
        .child(UiIcon(icon, P.fileIcon).text_color(t.muted))
        .child(content);
    const text = (value, mono = false, color = t.foreground) =>
      div()
        .min_w(0)
        .truncate()
        .text_size(P.text)
        .text_color(color)
        .when(mono, (el) => el.font_family(codeFont()))
        .child(value);
    const committedBy = commit.committer && commit.committer !== commit.author ? `\nCommitted by ${commit.committer} · ${stamp(commit.committedAt)}` : "";
    return (
      v_flex()
        // Per commit, so picking another starts at the top.
        .id(`commit-detail-${commit.hash}`)
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .child(
          // Subject and body in one selectable text, so one drag copies both; the subject bold, both
          // in foreground (hierarchy by weight, as GitHub Desktop does).
          div()
            .px(P.px)
            .pt(8)
            .child(
              TextView.markdown(`commit-message-${commit.hash}`, messageMarkdown(commit))
                .selectable(true)
                .text_size(P.body)
                .line_height(P.line / P.body)
                .text_color(t.foreground),
            ),
        )
        .child(this.renderDetailActions(commit))
        .child(
          v_flex()
            .pt(P.section)
            .child(meta("user", text(commit.author), `${commit.author} <${commit.email}>${committedBy}`))
            .child(meta("clock", text(`${stamp(commit.at)} · ${timeAgo(commit.at)}`, true, t.muted), stampFull(commit.at)))
            .child(
              meta(
                "hash",
                h_flex()
                  .gap(4)
                  .items_center()
                  .child(
                    // Selectable too, so the hash can be copied without the button.
                    TextView.markdown(`commit-hash-${commit.hash}`, commit.short)
                      .selectable(true)
                      .text_size(P.text)
                      .font_family(codeFont())
                      .text_color(t.foreground),
                  )
                  .child(
                    h_flex()
                      .gap(P.groupGap)
                      .child(
                        PaneButton({
                          id: "commit-copy",
                          icon: "copy",
                          label: "Copy full hash",
                          onClick: (cx) => {
                            cx.write_to_clipboard(commit.hash);
                            notify({ title: "Copied", body: commit.hash, level: "info", timeout: 2000 });
                          },
                        }),
                      )
                      .when(Boolean(url), (el) =>
                        el.child(PaneButton({ id: "commit-open", icon: "arrow-square-out", label: "Open on GitHub", onClick: (cx) => cx.open_url(url) })),
                      ),
                  ),
                commit.hash,
              ),
            )
            .when(commit.refs.length > 0, (el) =>
              el.child(
                meta(
                  // Refs are bookmarks on a commit; `tag` already means "group by prefix" (design/icons.json).
                  "bookmark-simple",
                  h_flex()
                    .flex_1()
                    .min_w(0)
                    .flex_wrap()
                    .gap(4)
                    .py(2)
                    .children(commit.refs.map((ref) => RefLabel({ ...ref, color: t.foreground, full: true }))),
                ),
              ),
            ),
        )
        .child(div().mt(P.section).h(1).flex_none().bg(t.border))
        .child(this.renderCommitFiles())
        .child(div().h(P.end).flex_none())
    );
  },

  renderCommitFiles() {
    const t = theme();
    const files = v_flex().id("commit-files").flex_none();
    const title = (children) => h_flex().h(P.title).px(P.px).items_center().text_size(P.titleText).font_medium().text_color(t.muted).children(children);
    if (this.commitFilesError)
      return files.child(
        v_flex()
          .px(P.px)
          .py(4)
          .gap(6)
          .child(div().text_size(P.titleText).text_color(t.ansi1).whitespace_normal().child(`Could not read the files: ${this.commitFilesError}`))
          .child(TextButton({ id: "commit-files-retry", label: "Retry", onClick: (cx) => this.loadCommitFiles(this.selectedCommit, cx) }).self_start()),
      );
    // Git usually answers at once: nothing for the first 300ms, so Loading… doesn't flash.
    if (this.commitFilesLoading) return files.when(Boolean(this.commitFilesSlow), (el) => el.child(title([div().font_normal().child("Loading files…")])));
    const list = this.commitFiles;
    const merge = this.selectedCommit?.parents.length > 1;
    if (!list.length) return files.child(title([div().child("No files changed")]));
    const add = list.reduce((n, f) => n + f.add, 0);
    const del = list.reduce((n, f) => n + f.del, 0);
    const limit = this.settings.limits.files;
    return files
      .child(
        title([
          div()
            .flex_1()
            .child(`${grouped(list.length)} ${list.length === 1 ? "file" : "files"} changed`),
          h_flex()
            .w(P.delta)
            .flex_none()
            .font_family(codeFont())
            .child(
              div()
                .w(P.half)
                .text_right()
                .text_color(t.ansi2)
                .child(add ? `+${grouped(add)}` : ""),
            )
            .child(
              div()
                .w(P.half)
                .text_right()
                .text_color(t.ansi1)
                .child(del ? `−${grouped(del)}` : ""),
            ),
        ]).when(merge, (el) => el.tooltip("Compared with the first parent")),
      )
      .child(
        v_flex()
          .px(P.inset)
          .children(list.slice(0, limit).map((file) => this.commitFileRow(file))),
      )
      .when(list.length > limit, (el) =>
        el.child(
          div()
            .px(P.px)
            .py(4)
            .text_size(P.secondary)
            .text_color(t.muted)
            .child(`Showing the first ${grouped(limit)} of ${grouped(list.length)} files.`),
        ),
      );
  },

  // A file the commit changed: Changes' flat row (no chevron slot, so its icon lines up with the
  // metadata icons); hovering offers Preview of the file as it is now.
  commitFileRow(file) {
    const t = theme();
    const parts = file.path.split("/");
    const name = parts.pop();
    const key = `commit-file:${file.path}`;
    const open = shared("awsome-changes.selection");
    return TreeRow({
      id: key,
      flat: true,
      icon: FileIcon({ icons: this.fileIcons, path: `${this.root}/${file.path}`, color: t.muted, size: P.fileIcon }),
      name,
      color: gitColor(t, file.status),
      strike: file.status === "D",
      dir: parts.join("/"),
      delta: file.binary ? { add: "", del: "" } : { add: file.add ? grouped(file.add) : "", del: file.del ? grouped(file.del) : "" },
      actions:
        this.hoverKey === key ? [PaneButton({ id: `preview-${key}`, icon: "eye", label: "Preview", onClick: (cx) => this.openFile(file.path, cx) })] : null,
      selected: open?.path === file.path && open?.scope === "commit",
      // The status in words, where a rename came from, binary; the path only if cut off.
      tip: tipFor([
        cutOff(name, parts.join("/"), this.rowRoom(0, true)) ? file.path : "",
        capital(GIT_WORD[file.status]),
        file.from ? `Renamed from ${file.from}` : "",
        file.binary ? "Binary file" : "",
      ]),
      onHover: this.hover(key),
      onMenu: (cx) => this.openCommitFileMenu(file, cx),
      onClick: (cx) => this.pick(file, "commit", cx),
    });
  },
};
