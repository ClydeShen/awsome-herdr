import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, window } from "herdr";
import { narrow, toggleSidebar } from "./sidebar-toggle.js";

export class Brand {
  button(id, icon, action) {
    const t = theme();
    return div()
      .id(id)
      .size(26)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(6)
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action)
      .child(icon);
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    return h_flex()
      .size_full()
      .bg(t.chrome)
      .pl(collapsed ? 6 : 14)
      .pr(10)
      .gap(4)
      .items_center()
      .text_size(13.5)
      .when(window()?.platform === "macos" && !window()?.fullscreen && !collapsed, (el) => el.pl(76))
      .when(!collapsed, (el) =>
        el.child(
          h_flex()
            .flex_1()
            .gap(8)
            .items_center()
            .child(image("frame/welcome/herdr.png").size(20).rounded(5))
            .child(div().font_semibold().text_color(t.foreground).child("Herdr")),
        ),
      )
      .when(!collapsed, (el) => el.child(this.button("search", svg("mods/workspace-chrome/search.svg").size(15), () => run("mod.open", { name: "picker" }))))
      .when(!(collapsed && window()?.platform === "macos"), (el) =>
        el.child(this.button("sidebar-toggle", svg("mods/workspace-chrome/sidebar.svg").size(15), toggleSidebar)),
      );
  }
}
