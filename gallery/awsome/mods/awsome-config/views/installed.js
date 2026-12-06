import { div } from "gpui-kit";
import { v_flex, h_flex, Input } from "gpui-base";
import { layout } from "herdr";
import { modUse, filterInstalled } from "../model.js";
import { USE, INSTALLED_TABS, S } from "./shared.js";

export const installedMethods = {
  installedPage(t) {
    const shown = layout();
    const group = (rows) =>
      v_flex()
        .rounded(S.cardRadius)
        .border_1()
        .border_color(t.border)
        .bg(t.popover)
        .px(S.rowPadX)
        .children(
          rows.map((row, index) => {
            const use = modUse(row.name, shown, this.keys);
            const settings = this.mods.some((m) => m.name === row.name);
            return h_flex()
              .id(`bc-installed-${row.name}`)
              .w_full()
              .gap(16)
              .py(10)
              .items_center()
              .when(index < rows.length - 1, (el) => el.border_b(1).border_color(t.border))
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(2)
                  .child(div().text_size(14).text_color(t.foreground).truncate().child(row.title))
                  .child(
                    div()
                      .text_size(11.5)
                      .text_color(t.dim)
                      .font_family("JetBrains Mono")
                      .child(row.missing ? `${row.name} · no mod.json` : row.name),
                  ),
              )
              .child(
                div()
                  .flex_none()
                  .w(60)
                  .text_size(12.5)
                  .text_color(t.dim)
                  .child(row.version ?? ""),
              )
              .child(
                div()
                  .flex_none()
                  .w(110)
                  .text_size(12.5)
                  .text_color(use ? t.muted : t.dim)
                  .child(USE[use] ?? "Not used here"),
              )
              .child(
                div()
                  .flex_none()
                  .w(80)
                  .flex()
                  .justify_end()
                  .when(settings, (el) =>
                    el.child(
                      this.button(t, `bc-installed-settings-${row.name}`, "Settings", (cx) => {
                        this.section = row.name;
                        this.handle.focus();
                        cx.notify();
                      }),
                    ),
                  ),
              );
          }),
        );
    const rows = filterInstalled(this.installed, this.installedTab, this.installedSearch.value());
    const count = (tab) => this.installed.filter((r) => r.herdr === (tab === "herdr")).length;
    const tabs = Object.fromEntries(Object.entries(INSTALLED_TABS).map(([id, label]) => [id, `${label} ${count(id)}`]));
    return v_flex()
      .gap(S.sectionGap)
      .child(
        v_flex()
          .gap(S.titleDescGap)
          .child(
            h_flex()
              .h(S.headerRow)
              .px(S.headingIndent)
              .gap(10)
              .items_center()
              .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Installed mods"))
              .child(div().text_size(12.5).text_color(t.dim).child(String(this.installed.length)))
              .child(div().flex_1())
              .child(this.iconButton(t, "bc-close", "x", "Close (Esc)", () => this.dismiss())),
          )
          .child(
            div()
              .px(S.headingIndent)
              .text_size(12.5)
              .text_color(t.dim)
              .child(
                this.installedTab === "herdr"
                  ? "Herdr's own mods, which it replaces on every start. Where each is used is for the layout on screen now."
                  : "Every mod you added to mods/. Where each is used is for the layout on screen now.",
              ),
          ),
      )
      .child(
        h_flex()
          .px(S.headingIndent)
          .gap(12)
          .items_center()
          .child(
            this.segments(t, "bc-installed-tab", tabs, this.installedTab, (tab, cx) => {
              this.installedTab = tab;
              cx.notify();
            }),
          )
          .child(div().flex_1())
          .child(
            div()
              .w(220)
              .h(28)
              .px(8)
              .flex()
              .items_center()
              .rounded(7)
              .border_1()
              .border_color(t.border)
              .bg(t.background)
              .text_size(13)
              .child(Input.new(this.installedSearch).h(26).w_full().text_color(t.foreground)),
          ),
      )
      .when(rows.length > 0, (el) => el.child(group(rows)))
      .when(!rows.length, (el) =>
        el.child(
          div()
            .py(14)
            .text_size(13)
            .text_color(t.dim)
            .child(this.installedSearch.value().trim() ? "No mods match your search." : "No mods here."),
        ),
      );
  },
};
