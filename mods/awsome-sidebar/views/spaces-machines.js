// The machine headers and rows of the spaces list: their state, login, reconnect and add-space buttons.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, machines, run, openOverlay, hc } from "herdr";
import { TEXT, Icon } from "./ui.js";

export const machineMethods = {
  machineLoading(m, sp = spaces()) {
    const layout = machines().find((k) => k.name === m)?.layout;
    return (
      layout === "loading" ||
      (!layout && this.machines.some((k) => k.name === m && k.state === "connected")) ||
      sp.some((s) => (s.machine ?? null) === m && !this.shown.has(s.id))
    );
  },

  loadingRow(m, t, collapsed) {
    return div()
      .id(`machine-loading-${m ?? "local"}`)
      .h(28)
      .flex_none()
      .px(8)
      .text_size(TEXT.small)
      .text_color(t.dim)
      .child(collapsed ? "…" : "Loading…");
  },

  newSpaceRow(m, t, collapsed) {
    return h_flex()
      .id(`machine-new-${m ?? "local"}`)
      .h(28)
      .flex_none()
      .px(8)
      .gap(7)
      .items_center()
      .rounded(7)
      .text_size(TEXT.small)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => run("space.new", { machine: m ?? "" }))
      .child(Icon("plus", 12))
      .when(!collapsed, (el) => el.child("New space there"));
  },

  // A machine that was rebuilt or replaced: one click connects to the new one.
  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  },

  // The command that fixes a machine waiting for a password or a host key.
  loginCommand(m) {
    const machine = this.machines.find((k) => k.name === m);
    return machine?.state === "needs_login" ? `hc machine login ${m}` : null;
  },

  // The row under a machine's header that needs a login, with the command to copy.
  loginRow(m, t) {
    const login = this.loginCommand(m);
    if (!login) return null;
    return v_flex()
      .px(8)
      .pb(6)
      .gap(3)
      .flex_none()
      .child(div().text_size(TEXT.small).text_color(t.blocked).child("needs a login: run"))
      .child(
        h_flex()
          .gap(5)
          .items_center()
          // The full command only when it's cut off: the sidebar less its padding and the copy button (L20).
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .when(login.length * 6.5 > (this.width ?? 260) - 48, (el) => el.tooltip(login))
              .text_size(TEXT.small)
              .text_color(t.muted)
              .child(login),
          )
          .child(
            div()
              .id(`machine-login-copy-${m}`)
              .flex_none()
              .px(5)
              .py(2)
              .rounded(4)
              .text_size(TEXT.small)
              .text_color(t.foreground)
              .bg(t.raised)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                cx.write_to_clipboard(login);
                this.copiedLogin = login;
                cx.notify();
              })
              .child(this.copiedLogin === login ? "Copied" : "Copy"),
          ),
      );
  },

  // Replace the machine's profile with one for the core that answers there now.
  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = (this.reconnecting[name] ??= { machine, removed: false });
    state.busy = true;
    state.error = null;
    this.saveReconnecting();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const ask = async (args) => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try {
              error = JSON.parse(r.stdout || r.stderr).error?.message;
            } catch {
              /* The core's answer wasn't JSON: its text says what went wrong. */
            }
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          this.saveReconnecting();
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      this.saveReconnecting();
      this.refreshMachines(cx);
      cx.notify();
    });
  },

  saveReconnecting() {
    try {
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    } catch {
      /* The state is kept in memory when it can't be saved. */
    }
  },

  machineHeader(m, t, collapsed) {
    const machine = this.machines.find((k) => k.name === m);
    const repair = this.reconnecting[m];
    const connected = !m || machine?.state === "connected";
    const rebuilt = this.rebuilt(machine) || Boolean(repair);
    const login = this.loginCommand(m);
    const head = h_flex()
      .id(`machine-${m ?? "local"}`)
      .h(26)
      .flex_none()
      .px(collapsed ? 2 : 8)
      .gap(7)
      .items_center()
      .text_size(TEXT.caption)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        if (collapsed && login) {
          run("app.settings", { section: "machines" });
          return;
        }
        if (!this.folded.delete(m)) this.folded.add(m);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        cx.notify();
      })
      .child(Icon(m ? "server" : "monitor", 13));
    if (collapsed) return head;
    return (
      head
        .child(
          div()
            .flex_1()
            .truncate()
            .child(m ?? "This computer"),
        )
        .when(!connected && !rebuilt && !login, (el) =>
          el.child(
            div()
              .flex_none()
              .child((machine?.state ?? "asleep").replace(/_/g, " ")),
          ),
        )
        // Rebuilt or replaced: one click connects to the core that answers there now.
        .when(rebuilt, (el) =>
          el.child(
            h_flex()
              .flex_none()
              .gap(3)
              .items_center()
              .child(
                div()
                  .max_w(140)
                  .truncate()
                  .child(repair?.error || "rebuilt ·"),
              )
              .child(
                div()
                  .id(`machine-connect-${m}`)
                  .text_color(repair?.error ? t.blocked : t.muted)
                  .hover((s) => s.text_color(t.foreground))
                  .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    this.reconnect(machine, cx);
                  })
                  .child(repair?.busy ? "Connecting…" : "Connect"),
              ),
          ),
        )
        // The core says the machine stops its agents when the connection ends.
        .when(machine?.keeps_running_after_logout === false, (el) =>
          el.child(
            div()
              .id(`machine-logout-${m}`)
              .flex_none()
              .text_color(t.blocked)
              .tooltip("Agents stop when you disconnect. Click for the fix.")
              .on_click((_e, cx) => {
                cx.stop_propagation();
                openOverlay({ mod: "machine-add", kind: "dialog", width: 560 });
              })
              .child("⚠"),
          ),
        )
        .when(connected, (el) => el.child(this.machineAddButton(m, t)))
        .child(
          div()
            .size(6)
            .rounded(3)
            .flex_none()
            .bg(connected ? t.ansi2 : t.dim),
        )
        .child(Icon(`chevron-${this.folded.has(m) ? "right" : "down"}`, 11))
    );
  },

  machineAddButton(m, t) {
    return div()
      .id(`machine-add-${m ?? "local"}`)
      .flex_none()
      .px(4)
      .rounded(4)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run("space.new", { machine: m ?? "" });
      })
      .child("+");
  },
};
