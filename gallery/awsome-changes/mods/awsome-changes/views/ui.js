import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, settings } from "herdr";
import { fileIcon } from "../file-icons.js";

export const TEXT = { badge: 10, caption: 11, small: 12, menu: 12.8, body: 13 };
export const RADIUS = { small: 4, control: 6, row: 7, button: 8, panel: 10 };
export const SIZE = {
  button: 32,
  header: 42,
  paneHeader: 30,
  tab: 29,
  row: 28,
  group: 30,
  menu: 31,
  icon: 26,
  iconSmall: 20,
};

export const SPIN_MS = 900;

const ICONS = "mods/awsome-changes/icons";

export const codeFont = () => settings().font_family ?? "JetBrains Mono";
export const codeSize = () => settings().font_size ?? 14;
export const zoomScale = () => settings().zoom || 1;
export const isLightTheme = () => settings().dark === false;

export const Icon = (name, size = 14) => svg(`${ICONS}/${name}.svg`).size(size).flex_none();

export function FileIcon({ icons, path, dir = false, open = false, color, size = 14 }) {
  const picture = fileIcon(icons, path, { dir, open, light: isLightTheme() });
  if (picture) return image(picture).size(size).flex_none();
  return Icon("file", size).text_color(color);
}

export function Panel({ id, framed = true }) {
  const t = theme();
  return v_flex()
    .id(id)
    .size_full()
    .min_h(0)
    .overflow_hidden()
    .bg(t.background)
    .text_color(t.foreground)
    .text_size(TEXT.body)
    .when(framed, (el) => el.rounded(RADIUS.panel).border_1().border_color(t.border));
}

export function PaneBar() {
  const t = theme();
  return h_flex().h(SIZE.paneHeader).flex_none().px(10).gap(8).items_center().border_b(1).border_color(t.border).text_size(TEXT.small);
}

export function DiffStat({ add, del }) {
  const t = theme();
  return h_flex()
    .flex_none()
    .gap(5)
    .text_size(TEXT.caption)
    .when(add > 0, (el) => el.child(div().text_color(t.ansi2).child(`+${add}`)))
    .when(del > 0, (el) => el.child(div().text_color(t.ansi1).child(`−${del}`)));
}

export function Message(text, error = false) {
  const t = theme();
  return div()
    .flex_none()
    .p(8)
    .text_size(TEXT.small)
    .whitespace_normal()
    .text_color(error ? t.ansi1 : t.dim)
    .child(text);
}

export const PANEL = {
  header: 30,
  px: 10,
  gap: 8,
  text: 12,
  icon: 14,
  pad: 3,
  radius: 4,
  groupGap: 2,
  separator: 12,
  inset: 4,
  rowPx: 6,
  tree: 22,
  indent: 12,
  chevron: 12,
  fileIcon: 16,
  treeGap: 4,
  list: 28,
  title: 28,
  titleText: 11,
  body: 13,
  secondary: 11,
  delta: 64,
  half: 32,
  box: 84,
  boxPx: 10,
  boxPy: 7,
  button: 32,
  buttonRadius: 8,
  trigger: 30,
  end: 12,
  section: 12,
  line: 20,
};
const P = PANEL;

export const HISTORY = {
  lane: 16,
  lanes: 6,
  dot: 8,
  ring: 10,
  ringStroke: 2,
  line: 1,
  labelMax: 120,
  labels: 2,
  labelPx: 5,
  labelRadius: 4,
  labelText: 10,
  time: 28,
  subjectMin: 64,
  labelMin: 32,
  detailShare: 0.4,
  detailMin: 120,
  listRows: 3,
  loadAhead: 10,
};

export const UiIcon = (name, size) =>
  svg(name.includes("/") ? name : `mods/awsome-icons/ui/${name}.svg`)
    .size(size)
    .flex_none();

export function PaneButton({ id, icon, label, onClick, active = false, spinning = false }) {
  const t = theme();
  return div()
    .id(id)
    .p(P.pad)
    .flex_none()
    .rounded(P.radius)
    .cursor_pointer()
    .text_color(active ? t.foreground : t.dim)
    .when(active, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .accessibility_label(label)
    .tooltip(label)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      onClick(cx);
    })
    .child((spinning ? UiIcon(icon, P.icon).spin(SPIN_MS) : UiIcon(icon, P.icon)).id(`${id}-icon`));
}

export function FrameHeader({ name, views, tools, onName }) {
  const t = theme();
  const group = (items) => h_flex().flex_none().gap(P.groupGap).items_center().children(items);
  return h_flex()
    .h(P.header)
    .flex_none()
    .px(P.px)
    .gap(P.gap)
    .items_center()
    .bg(t.background)
    .border_b(1)
    .border_color(t.border)
    .text_size(P.text)
    .child(
      div()
        .flex_1()
        .min_w(0)
        .truncate()
        .font_family(codeFont())
        .text_color(t.muted)
        .child(name)
        .when(Boolean(onName), (el) =>
          el
            .id("frame-name")
            .cursor_pointer()
            .hover((s) => s.text_color(t.foreground))
            .tooltip("Show files")
            .on_click((_e, cx) => {
              cx.stop_propagation();
              onName(cx);
            }),
        ),
    )
    .child(group(views))
    .child(div().w(1).h(P.separator).flex_none().bg(t.border))
    .child(group(tools));
}
