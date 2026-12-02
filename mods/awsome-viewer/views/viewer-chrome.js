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
  headState() {
    return [this.deleted ? "Deleted" : null, this.viewerEntry()?.preview ? "Preview" : null].filter(Boolean);
  },

  viewerHead() {
    const file = this.file;
    if (!file) return null;
    const name = baseName(file.path);
    const folder = file.path.slice(file.root.length + 1, -name.length - 1);
    const picture = fileIcon(this.fileIcons, file.path, { light: isLight(theme().background) });
    return {
      title: `${this.dirty() ? "*" : ""}${name}`,
      detail: [folder, ...this.headState()].filter(Boolean).join(" · "),

      ...(picture ? { icon: picture, color: true } : { icon: "mods/awsome-viewer/icons/file.svg" }),
    };
  },

  headTarget() {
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

  headerShowsTitle() {
    const find = (node) => node?.content?.pane?.header?.content?.mod ?? (node?.children ?? []).map(find).find(Boolean);
    return find(layout()) === "awsome-changes";
  },

  openInButton(anchor) {
    const file = this.file;
    const editors = !file || file.on ? [] : foundEditors();
    if (!editors.length) return null;
    const editorTip = editors.length === 1 ? `Open in ${editors[0].name}` : "Open in editor";
    return div()
      .flex_none()
      .child(
        this.chooser({
          id: "viewer-open-in",
          accessibilityLabel: editorTip,
          width: 200,
          anchor,
          trigger: PaneButton({ id: "viewer-open-in-trigger", icon: "arrow-square-out", label: editorTip, active: this.openMenu === "viewer-open-in" }),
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
              .child(PaneButton({ id: "viewer-slot-close", icon: "x", label: "Close preview (Esc)", onClick: (cx) => this.closeSlot(cx) })),
          ),
      )
      .when(Boolean(preview), (el) =>
        el.child(
          TextButton({
            id: "viewer-keep",
            label: "Keep tab",
            tip: "Pin this preview tab",
            onClick: (cx) => {
              this.setViewer(this.viewerId, { preview: false });
              cx.notify();
            },
          }),
        ),
      )
      .when(Boolean(openIn), (el) => el.child(openIn));
  },

  hasKeyboard() {
    return Boolean(this.editorFocused || this.lineFocused || this.aiFocused || this.slotFocus?.is_focused());
  },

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

  zoomEnds() {
    const state = zoomState();
    if (!state) return false;
    const at = focused();
    return !this.slotShown() || at?.tab !== state.tab || at?.pane !== state.pane;
  },

  takeFocus(cx) {
    if (this.code && this.editorShown()) this.code.focus();
    else this.slotFocus?.focus();
    cx.notify();
  },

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
