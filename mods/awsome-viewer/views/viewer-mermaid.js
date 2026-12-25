import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, exec, theme } from "herdr";
import { isLight } from "../files/file-icons.js";
import { mermaidKey, renderMermaidPng } from "../files/mermaid.js";
import { pickFetchImage, shellPlatform } from "../files/shell.js";
import { Icon, TEXT } from "./ui.js";

const CACHE = "mods/awsome-viewer/.cache";
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;
const MAX_VIEW_H = 480;

function clampZoom(z) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(z * 100) / 100));
}

function pillButton(id, label, onClick, active = false, disabled = false) {
  const t = theme();
  return div()
    .id(id)
    .h(22)
    .px(6)
    .flex()
    .items_center()
    .justify_center()
    .rounded(4)
    .text_size(TEXT.caption)
    .text_color(active ? t.foreground : t.dim)
    .when(active, (el) => el.bg(t.selected))
    .when(!disabled, (el) =>
      el
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => {
          cx.stop_propagation();
          onClick(cx);
        }),
    )
    .child(label);
}

export const mermaidMethods = {
  mermaidStateFor(key) {
    this.mermaidStates ??= new Map();
    if (!this.mermaidStates.has(key)) {
      this.mermaidStates.set(key, { mode: "preview", zoom: 1, panX: 0, panY: 0, drag: null, hovered: false, canvasW: 0 });
    }
    return this.mermaidStates.get(key);
  },

  mermaidCacheFor(key) {
    this.mermaidCache ??= new Map();
    return this.mermaidCache.get(key) ?? null;
  },

  ensureMermaidRendered(block, light, cx) {
    const key = mermaidKey(block.text, light);
    this.mermaidCache ??= new Map();
    this.mermaidPending ??= new Set();
    if (this.mermaidCache.has(key) || this.mermaidPending.has(key)) return key;
    this.mermaidPending.add(key);
    cx.spawn(async (cx) => {
      let result = { key, error: "Render failed" };
      try {
        result = await renderMermaidPng(block.text, {
          light,
          cacheDir: `${appHome()}/${CACHE}`,
          cacheRel: CACHE,
          readFile,
          renderLocal:
            this.hasMmdc === false
              ? null
              : async (code, { light: isLt, outPath, cacheDir, key: mKey }) => {
                  const mmdPath = `${cacheDir}/${mKey}.mmd`;
                  await mkdir(cacheDir, { recursive: true }).catch(() => {});
                  await writeFile(mmdPath, code).catch(() => {});
                  const res = await exec("mmdc", ["-i", mmdPath, "-o", outPath, "-t", isLt ? "default" : "dark", "-b", "transparent"], {
                    timeout: 20000,
                  }).catch(() => null);
                  await unlink(mmdPath).catch(() => {});
                  if (res?.code === 0) {
                    this.hasMmdc = true;
                    return true;
                  }
                  if (!res) this.hasMmdc = false;
                  return false;
                },
          fetchFile: async (url, base) => {
            const { program, args } = pickFetchImage(url, base, shellPlatform());
            const res = await exec(program, args, { timeout: 20000 }).catch(() => null);
            return res?.code === 0 ? res.stdout.trim() : null;
          },
        });
      } catch {
        result = { key, error: "Render failed" };
      } finally {
        this.mermaidPending.delete(key);
        if (!this.closed) {
          this.mermaidCache.set(key, result);
          cx.notify();
        }
      }
    });
    return key;
  },

  mermaidFloatingBar(id, block, i, state, entry, light) {
    const t = theme();
    const isPreview = state.mode === "preview";
    const pct = `${Math.round(state.zoom * 100)}%`;
    const copied = this.copiedCode === i;
    return h_flex()
      .id(`${id}-bar`)
      .absolute()
      .top(6)
      .right(6)
      .h(26)
      .px(4)
      .gap(2)
      .items_center()
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .shadow_sm()
      .when(isPreview && Boolean(entry?.copy), (el) =>
        el
          .child(
            pillButton(
              `${id}-zoom-out`,
              "−",
              (cx) => {
                state.zoom = clampZoom(state.zoom - ZOOM_STEP);
                cx.notify();
              },
              false,
              state.zoom <= MIN_ZOOM,
            ),
          )
          .child(
            pillButton(`${id}-zoom-reset`, pct, (cx) => {
              state.zoom = 1;
              state.panX = 0;
              state.panY = 0;
              cx.notify();
            }),
          )
          .child(
            pillButton(
              `${id}-zoom-in`,
              "+",
              (cx) => {
                state.zoom = clampZoom(state.zoom + ZOOM_STEP);
                cx.notify();
              },
              false,
              state.zoom >= MAX_ZOOM,
            ),
          ),
      )
      .when(Boolean(entry?.error), (el) =>
        el.child(
          pillButton(`${id}-retry`, "Retry", (cx) => {
            this.mermaidCache?.delete(mermaidKey(block.text, light));
            this.ensureMermaidRendered(block, light, cx);
            cx.notify();
          }),
        ),
      )
      .child(
        pillButton(
          `${id}-mode`,
          isPreview ? "Code" : "Preview",
          (cx) => {
            state.mode = isPreview ? "code" : "preview";
            cx.notify();
          },
          false,
        ),
      )
      .child(
        div()
          .id(`${id}-copy`)
          .size(22)
          .flex()
          .items_center()
          .justify_center()
          .rounded(4)
          .cursor_pointer()
          .text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => {
            cx.stop_propagation();
            this.copyCode(block.text, i, cx);
          })
          .child(Icon(copied ? "check" : "copy", 12)),
      );
  },

  mermaidCanvas(id, state, entry) {
    const zoomed = state.zoom !== 1 || state.panX !== 0 || state.panY !== 0;
    const dragging = Boolean(state.drag);
    const fitScale = state.canvasW > 0 && entry.width > state.canvasW ? state.canvasW / entry.width : 1;
    const fitW = Math.round(entry.width * fitScale);
    const fitH = Math.round(entry.height * fitScale);
    const drawW = Math.round(fitW * state.zoom);
    const drawH = Math.round(fitH * state.zoom);
    const viewH = Math.min(MAX_VIEW_H, Math.max(120, fitH + 16));
    return div()
      .id(`${id}-canvas`)
      .relative()
      .w_full()
      .when(zoomed, (el) => el.h(viewH).overflow_hidden())
      .when(dragging, (el) => el.cursor_grabbing())
      .when(!dragging && zoomed, (el) => el.cursor_grab())
      .on_mouse_down("left", (e, cx) => {
        if (e.bounds?.width > 0) state.canvasW = e.bounds.width;
        if (e.click_count === 2) {
          state.zoom = 1;
          state.panX = 0;
          state.panY = 0;
          state.drag = null;
          cx.notify();
          return;
        }
        state.drag = { sx: e.position.x, sy: e.position.y, ox: state.panX, oy: state.panY };
      })
      .on_mouse_move((e, cx) => {
        if (e.bounds?.width > 0) state.canvasW = e.bounds.width;
        if (!state.drag) return;
        if (e.pressed_button !== "left") {
          state.drag = null;
          cx.notify();
          return;
        }
        state.panX = Math.round(state.drag.ox + (e.position.x - state.drag.sx));
        state.panY = Math.round(state.drag.oy + (e.position.y - state.drag.sy));
        cx.notify();
      })
      .on_mouse_up("left", (_e, cx) => {
        if (!state.drag) return;
        state.drag = null;
        cx.notify();
      })
      .on_scroll_wheel((e, cx) => {
        if (e.bounds?.width > 0) state.canvasW = e.bounds.width;
        if (!e.modifiers?.control && !e.modifiers?.platform && !e.modifiers?.alt) return;
        const dy = e.delta_lines?.y ?? e.delta?.y ?? 0;
        if (!dy) return;
        state.zoom = clampZoom(state.zoom + (dy > 0 ? ZOOM_STEP : -ZOOM_STEP));
        cx.stop_propagation();
        cx.notify();
      })
      .when(!zoomed, (el) => el.child(div().w_full().py(4).flex().items_center().justify_center().child(image(entry.copy).flex_none().max_w_full())))
      .when(zoomed, (el) =>
        el.child(
          div()
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .child(div().relative().left(state.panX).top(state.panY).flex_none().child(image(entry.copy).w(drawW).h(drawH))),
        ),
      );
  },

  previewMermaid(block, i, cx) {
    const t = theme();
    const light = isLight(t.background);
    const key = this.ensureMermaidRendered(block, light, cx);
    const entry = this.mermaidCacheFor(key);
    const state = this.mermaidStateFor(key);
    const id = `viewer-mermaid-${this.viewerId}-${i}`;
    const showBar = state.hovered || state.mode === "code" || state.zoom !== 1 || state.panX !== 0 || state.panY !== 0;

    if (state.mode === "code") {
      return div()
        .id(id)
        .relative()
        .w_full()
        .on_hover((over, cx) => {
          if (state.hovered === over) return;
          state.hovered = over;
          cx.notify();
        })
        .child(this.previewCode(block, i, cx))
        .when(showBar, (el) => el.child(this.mermaidFloatingBar(id, block, i, state, entry, light)));
    }

    return div()
      .id(id)
      .relative()
      .w_full()
      .on_hover((over, cx) => {
        if (state.hovered === over) return;
        state.hovered = over;
        cx.notify();
      })
      .when(Boolean(entry?.copy), (el) => el.child(this.mermaidCanvas(id, state, entry)))
      .when(!entry, (el) => el.child(div().py(10).text_size(TEXT.caption).text_color(t.dim).child("Rendering diagram…")))
      .when(Boolean(entry?.error), (el) =>
        el.child(
          v_flex()
            .gap(6)
            .child(div().text_size(TEXT.caption).text_color(t.dim).child(entry.error))
            .child(this.previewCode(block, i, cx)),
        ),
      )
      .when(showBar, (el) => el.child(this.mermaidFloatingBar(id, block, i, state, entry, light)));
  },
};
