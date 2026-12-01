import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { focused, layout, panes, setShared, shared, theme } from "herdr";
import { baseName, hunkKey, isMarkdown } from "../files/model.js";
import { closeSlotForSpace } from "../files/slot.js";
import { editorId, foundEditors } from "../actions/outside.js";
import { fileIcon, isLight } from "../files/file-icons.js";
import { hideSlot, zoomIn, zoomOut, zoomState, zoomStillFits } from "../actions/zoom.js";
import { PaneButton, TextButton } from "./ui.js";

export const viewerChromeMethods = {
  // What the header says about the file besides its name.
  headState() {
    return [this.deleted ? "Deleted" : null, this.viewerEntry()?.preview ? "Preview" : null].filter(Boolean);
  },

  // What the pane's header row says, the same row a diff uses: file, folder, and whether
  // this is the shared tab. `*` marks unsaved edits (Notepad's mark: the sidebar's `●` already
  // means an agent wants you).
  viewerHead() {
    const file = this.file;
    if (!file) return null;
    const name = baseName(file.path);
    const folder = file.path.slice(file.root.length + 1, -name.length - 1);
    const picture = fileIcon(this.fileIcons, file.path, { light: isLight(theme().background) });
    return {
      title: `${this.dirty() ? "*" : ""}${name}`,
      detail: [folder, ...this.headState()].filter(Boolean).join(" · "),
      // color: a full-colour picture, which Awsome Changes' pane header draws untinted.
      ...(picture ? { icon: picture, color: true } : { icon: "mods/awsome-viewer/icons/file.svg" }),
    };
  },

  // The pane this copy's header goes to, and the header, or null when there's none to publish.
  headTarget() {
    // Never onto a tab in another space: that one has its own viewer.
    const entry = this.viewerEntry();
    const tab = entry && !this.wrongTab(entry) ? entry.tab : null;
    const pane = tab && panes().find((p) => p.mod === "awsome-viewer" && p.tab === tab)?.pane;
    const head = this.viewerHead();
    return pane && head ? { pane, head } : null;
  },

  publishHead() {
    const target = this.headTarget();
    if (!target) return;
    const heads = shared("pane-heads") ?? {};
    if (JSON.stringify(heads[target.pane]) !== JSON.stringify(target.head)) setShared("pane-heads", { ...heads, [target.pane]: target.head });
  },

  // Awsome Changes' pane header shows a published title. With any other header, the file
  // draws its own row, so there's always exactly one.
  headerShowsTitle() {
    const find = (node) => node?.content?.pane?.header?.content?.mod ?? (node?.children ?? []).map(find).find(Boolean);
    return find(layout()) === "awsome-changes";
  },

  // The menu of editors found on this computer, or null: none found, or the file is on another
  // machine. anchor: which edge of the button the menu lines up with.
  openInButton(anchor) {
    const file = this.file;
    const editors = !file || file.on ? [] : foundEditors();
    if (!editors.length) return null;
    return div()
      .flex_none()
      .child(
        this.chooser({
          id: "viewer-open-in",
          accessibilityLabel: "Open in editor",
          width: 200,
          anchor,
          trigger: PaneButton({ id: "viewer-open-in-trigger", icon: "arrow-square-out", label: "Open in editor", active: this.openMenu === "viewer-open-in" }),
          choices: editors.map((e) => ({ id: editorId(e), label: e.name })),
          onChoose: (id) => {
            this.openInEditor(
              editors.find((e) => editorId(e) === id),
              file.path,
            );
          },
        }),
      );
  },

  // floating: the actions stand alone over the file, so the editor menu goes with them; in a
  // header row it sits beside the file name instead, and Close stays the last button.
  viewerActions({ floating }) {
    const file = this.file;
    const preview = this.viewerEntry()?.preview;
    const openIn = floating ? this.openInButton("top_right") : null;
    const markdown = Boolean(file && isMarkdown(file.path));
    const previewing = this.showsPreview();
    const showView = (view) => (cx) => {
      this.setViewer(this.viewerId, { markdown: view });
      cx.notify();
    };
    const canAiEdit = this.editable() && !previewing && !this.gutterOn && !this.aiReviewActive();
    // Only changes that replaced something have old lines to show.
    const openable = this.gutterOn && !previewing ? (this.hunks ?? []).filter((hunk) => hunk.old.length).map(hunkKey) : [];
    const allOpen = openable.length > 0 && openable.every((key) => this.openHunks.has(key));
    return h_flex()
      .id("viewer-actions")
      .flex_none()
      .gap(6)
      .items_center()
      .when(canAiEdit, (el) =>
        el.child(
          PaneButton({
            id: "viewer-ai-edit",
            icon: "sparkle",
            label: "Edit with agent",
            active: Boolean(this.aiBarOpen || this.aiWaiting),
            onClick: (cx) => this.openAiBar(cx),
          }),
        ),
      )
      .when(markdown, (el) =>
        el.child(
          h_flex()
            .id("viewer-view")
            .gap(2)
            .child(PaneButton({ id: "viewer-view-preview", icon: "eye", label: "Rendered view", active: previewing, onClick: showView("preview") }))
            .child(PaneButton({ id: "viewer-view-code", icon: "code", label: "Source", active: !previewing, onClick: showView("code") })),
        ),
      )
      .when(openable.length > 0, (el) =>
        el.child(
          TextButton({
            id: "viewer-show-old",
            label: "Expand all",
            active: allOpen,
            onClick: (cx) => {
              this.openHunks = new Set(allOpen ? [] : openable);
              cx.notify();
            },
          }),
        ),
      )
      .when(this.slot && this.hovered, (el) =>
        el
          .when(markdown, (el) => el.child(div().w(1).h(12).flex_none().bg(theme().border)))
          .child(
            h_flex()
              .gap(2)
              .child(PaneButton({ id: "viewer-slot-tab", icon: "tabs", label: "Open in tab", onClick: (cx) => this.promoteToTab(file, cx) }))
              .child(
                zoomState()
                  ? PaneButton({ id: "viewer-slot-zoom", icon: "arrows-in-simple", label: "Exit zoom", onClick: (cx) => this.toggleZoom(cx) })
                  : PaneButton({ id: "viewer-slot-zoom", icon: "arrows-out-simple", label: "Zoom", onClick: (cx) => this.toggleZoom(cx) }),
              )
              .child(PaneButton({ id: "viewer-slot-close", icon: "x", label: "Close preview", onClick: (cx) => this.closeSlot(cx) })),
          ),
      )
      .when(Boolean(preview), (el) =>
        el.child(
          TextButton({
            id: "viewer-keep",
            label: "Keep tab",
            onClick: (cx) => {
              this.setViewer(this.viewerId, { preview: false });
              cx.notify();
            },
          }),
        ),
      )
      .when(Boolean(openIn), (el) => el.child(openIn));
  },

  // Whether this viewer has the keyboard: its editor, its line bar, its AI bar, or the column itself.
  hasKeyboard() {
    return Boolean(this.editorFocused || this.lineFocused || this.aiFocused || this.slotFocus?.is_focused());
  },

  // The preview column draws its own focus border (a layout block's `focus` only follows panes)
  // and ends a zoom that no longer fits; nothing else tells it when focus leaves the column.
  followSlotFrame(cx) {
    if (this.zoomEnds()) this.later(cx, () => zoomStillFits(this.slotShown()), "zoomPending");
    if (this.hasKeyboard() !== this.hadKeyboard)
      this.later(
        cx,
        () => {
          this.hadKeyboard = this.hasKeyboard();
        },
        "keyboardPending",
      );
  },

  // Whether the column's zoom no longer fits what it zoomed (zoomStillFits, actions/zoom.js).
  zoomEnds() {
    const state = zoomState();
    if (!state) return false;
    const at = focused();
    return !this.slotShown() || at?.tab !== state.tab || at?.pane !== state.pane;
  },

  // pane.go moved onto the column (mod.json "focusable"): the editor takes the keyboard, or the
  // column itself when there's no editor.
  takeFocus(cx) {
    if (this.code && this.editorShown()) this.code.focus();
    else this.slotFocus?.focus();
    cx.notify();
  },

  // The preview column's frame, as a pane's in the layout's main block: 1px border, radius 10,
  // accent while it has the keyboard. Pressing where no editor is gives the column the keyboard.
  slotFrame(root, t) {
    return root
      .rounded(10)
      .border_1()
      .border_color(this.hasKeyboard() ? t.accent : t.border)
      .track_focus(this.slotFocus)
      .on_mouse_down("left", (_e, cx) => {
        if (this.editorShown() || this.lineInput) return;
        this.slotFocus.focus();
        cx.notify();
      });
  },

  toggleZoom(cx) {
    if (zoomState()) zoomOut();
    else zoomIn();
    cx.notify();
  },

  closeSlot(cx) {
    const hide = () => {
      const space = this.activeSpaceId();
      setShared("awsome-viewer.slot", closeSlotForSpace(shared("awsome-viewer.slot"), space));
      this.slotPending = { want: false, until: Date.now() + 1000 };
      hideSlot();
    };
    if (this.dirty()) this.askToLetGo(cx, hide);
    else hide();
  },
};
