import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex, Input, Textarea } from "gpui-base";
import { S } from "./shared.js";
import { deleteTemplateFile, formatTemplateMarkdown, loadAgentsAndTemplates, saveTemplateFile, validTemplateName } from "../templates.js";

function formRow(t, label, hint, child) {
  return h_flex()
    .w_full()
    .gap(S.rowGap)
    .py(9)
    .px(S.rowPadX)
    .items_start()
    .border_b(1)
    .border_color(t.border)
    .child(
      v_flex()
        .w(150)
        .flex_none()
        .gap(2)
        .pt(4)
        .child(div().text_size(S.titleText).text_color(t.foreground).child(label))
        .when(Boolean(hint), (el) => el.child(div().text_size(S.descText).text_color(t.dim).child(hint))),
    )
    .child(div().flex_1().min_w(0).child(child));
}

function agentAvatar(t, agent) {
  if (agent.icon && !agent.tint) return image(agent.icon).size(18).flex_none().rounded(4);
  if (agent.icon && agent.tint) return svg(agent.icon).size(16).flex_none().text_color(t.muted);
  return div()
    .size(8)
    .flex_none()
    .rounded_full()
    .bg(agent.installed ? t.done : t.dim);
}

export const templateMethods = {
  ensureTemplatesLoaded(cx) {
    const st = this.tplState;
    if (st.loading || st.loaded) return;
    this.refreshTemplates(cx);
  },

  refreshTemplates(cx) {
    const st = this.tplState;
    if (st.loading) return;
    st.loading = true;
    st.error = null;
    cx.spawn(async (cx) => {
      try {
        const data = await loadAgentsAndTemplates();
        st.dir = data.dir;
        st.agents = data.agents;
        st.templates = data.templates;
        st.loaded = true;
      } catch (error) {
        st.error = String(error?.message ?? error);
      } finally {
        st.loading = false;
        cx.notify();
      }
    });
  },

  openTemplateEditor({ name = "", command = "", description = "", body = "", originalName = null }, cx) {
    this.tplInputs.name.set_value(name);
    this.tplInputs.command.set_value(command);
    this.tplInputs.description.set_value(description);
    this.tplInputs.body.set_value(body);
    this.tplState.editing = { originalName };
    this.tplState.confirmDelete = null;
    this.tplState.error = null;
    cx.notify();
  },

  closeTemplateEditor(cx) {
    this.tplState.editing = null;
    this.tplState.error = null;
    cx.notify();
  },

  saveTemplate(cx) {
    const st = this.tplState;
    if (st.saving || !st.editing) return;
    const name = validTemplateName(this.tplInputs.name.value());
    const command = this.tplInputs.command.value().trim();
    const description = this.tplInputs.description.value().trim();
    const body = this.tplInputs.body.value();
    if (!name) {
      st.error = "Invalid template name.";
      cx.notify();
      return;
    }
    if (!command) {
      st.error = "Command is required (e.g. codex --no-daemon).";
      cx.notify();
      return;
    }
    const originalName = st.editing.originalName;
    if (originalName !== name && st.templates.some((x) => x.name === name)) {
      st.error = `Template "${name}" already exists.`;
      cx.notify();
      return;
    }
    const text = formatTemplateMarkdown({ name, description, command, body });
    st.saving = true;
    st.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const res = await saveTemplateFile(st.dir, name, text);
        if (res.code !== 0) throw new Error(res.stderr || res.stdout || "Could not write template file.");
        if (originalName && originalName !== name) await deleteTemplateFile(st.dir, originalName).catch(() => null);
        st.editing = null;
        st.loaded = false;
        const data = await loadAgentsAndTemplates();
        st.dir = data.dir;
        st.agents = data.agents;
        st.templates = data.templates;
        st.loaded = true;
      } catch (error) {
        st.error = String(error?.message ?? error);
      } finally {
        st.saving = false;
        cx.notify();
      }
    });
  },

  removeTemplate(name, cx) {
    const st = this.tplState;
    if (st.saving) return;
    st.saving = true;
    st.error = null;
    cx.spawn(async (cx) => {
      try {
        const res = await deleteTemplateFile(st.dir, name);
        if (res.code !== 0) throw new Error(res.stderr || res.stdout || "Could not delete template.");
        if (st.editing?.originalName === name) st.editing = null;
        st.confirmDelete = null;
        const data = await loadAgentsAndTemplates();
        st.dir = data.dir;
        st.agents = data.agents;
        st.templates = data.templates;
        st.loaded = true;
      } catch (error) {
        st.error = String(error?.message ?? error);
      } finally {
        st.saving = false;
        cx.notify();
      }
    });
  },

  templateEditorCard(t) {
    const st = this.tplState;
    const isNew = !st.editing?.originalName;
    const box = (child, h = S.controlHeight, mono = false) =>
      div()
        .w_full()
        .h(h)
        .px(8)
        .flex()
        .items_center()
        .rounded(7)
        .border_1()
        .border_color(t.border)
        .bg(t.background)
        .text_size(13)
        .when(mono, (el) => el.font_family("JetBrains Mono"))
        .child(child);
    return v_flex()
      .gap(S.sectionTitleGap)
      .child(
        div()
          .px(S.headingIndent)
          .text_size(S.sectionTitle)
          .font_medium()
          .text_color(t.muted)
          .child(isNew ? "New template" : `Edit template: ${st.editing.originalName}`),
      )
      .child(
        v_flex()
          .rounded(S.cardRadius)
          .border_1()
          .border_color(t.accent)
          .bg(t.popover)
          .child(formRow(t, "Name", "File & command name", box(Input.new(this.tplInputs.name).h(26).w_full().text_color(t.foreground), S.controlHeight, true)))
          .child(
            formRow(t, "Command", "CLI & default flags", box(Input.new(this.tplInputs.command).h(26).w_full().text_color(t.foreground), S.controlHeight, true)),
          )
          .child(formRow(t, "Description", "Shown in lists", box(Input.new(this.tplInputs.description).h(26).w_full().text_color(t.foreground))))
          .child(
            formRow(
              t,
              "Instructions",
              "Sent at launch",
              div()
                .w_full()
                .p(8)
                .rounded(7)
                .border_1()
                .border_color(t.border)
                .bg(t.background)
                .text_size(13)
                .child(Textarea.new(this.tplInputs.body).w_full().text_color(t.foreground)),
            ),
          )
          .child(
            h_flex()
              .px(S.rowPadX)
              .py(10)
              .gap(8)
              .items_center()
              .when(Boolean(st.error), (el) => el.child(div().flex_1().min_w(0).text_size(12.5).text_color(t.blocked).child(st.error)))
              .when(!st.error, (el) => el.child(div().flex_1()))
              .child(this.button(t, "bc-tpl-cancel", "Cancel", (cx) => this.closeTemplateEditor(cx)))
              .child(
                div()
                  .id("bc-tpl-save")
                  .flex_none()
                  .px(14)
                  .py(5)
                  .rounded(7)
                  .bg(t.accent)
                  .text_size(13)
                  .font_medium()
                  .text_color(t.accent_foreground)
                  .when(st.saving, (el) => el.opacity(0.5))
                  .when(!st.saving, (el) => el.cursor_pointer().on_click((_e, cx) => this.saveTemplate(cx)))
                  .child(st.saving ? "Saving…" : "Save"),
              ),
          ),
      );
  },

  templateRow(t, tpl, last) {
    const confirming = this.tplState.confirmDelete === tpl.name;
    return h_flex()
      .id(`bc-tpl-row-${tpl.name}`)
      .w_full()
      .gap(12)
      .py(10)
      .px(S.rowPadX)
      .items_center()
      .when(!last, (el) => el.border_b(1).border_color(t.border))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(3)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(div().text_size(13.5).font_medium().text_color(t.foreground).child(tpl.name))
              .when(Boolean(tpl.command), (el) =>
                el.child(
                  div().px(6).py(1).rounded(4).bg(t.raised).text_size(11.5).font_family("JetBrains Mono").text_color(t.muted).truncate().child(tpl.command),
                ),
              ),
          )
          .when(Boolean(tpl.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(tpl.error)))
          .when(!tpl.error && Boolean(tpl.description), (el) => el.child(div().text_size(S.descText).text_color(t.dim).truncate().child(tpl.description))),
      )
      .when(!confirming, (el) =>
        el
          .child(
            this.button(t, `bc-tpl-edit-${tpl.name}`, "Edit", (cx) =>
              this.openTemplateEditor({ name: tpl.name, command: tpl.command, description: tpl.description, body: tpl.body, originalName: tpl.name }, cx),
            ),
          )
          .child(
            this.iconButton(t, `bc-tpl-del-${tpl.name}`, "trash", "Delete template", (cx) => {
              this.tplState.confirmDelete = tpl.name;
              cx.notify();
            }),
          ),
      )
      .when(confirming, (el) =>
        el
          .child(
            this.button(t, `bc-tpl-del-cancel-${tpl.name}`, "Cancel", (cx) => {
              this.tplState.confirmDelete = null;
              cx.notify();
            }),
          )
          .child(
            div()
              .id(`bc-tpl-del-ok-${tpl.name}`)
              .flex_none()
              .px(10)
              .py(5)
              .rounded(7)
              .border_1()
              .border_color(t.blocked)
              .bg(t.raised)
              .text_size(12.5)
              .font_medium()
              .text_color(t.blocked)
              .cursor_pointer()
              .hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => this.removeTemplate(tpl.name, cx))
              .child("Delete"),
          ),
      );
  },

  agentRow(t, agent, last) {
    return h_flex()
      .id(`bc-agent-row-${agent.key}`)
      .w_full()
      .gap(12)
      .py(10)
      .px(S.rowPadX)
      .items_center()
      .when(!last, (el) => el.border_b(1).border_color(t.border))
      .when(!agent.installed, (el) => el.opacity(0.55))
      .child(agentAvatar(t, agent))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .child(
            h_flex()
              .gap(8)
              .items_center()
              .child(div().text_size(13.5).text_color(t.foreground).child(agent.name))
              .child(
                div()
                  .text_size(11.5)
                  .text_color(agent.installed ? t.done : t.dim)
                  .child(agent.installed ? "Installed" : "Not installed"),
              ),
          )
          .when(Boolean(agent.command), (el) =>
            el.child(div().text_size(11.5).font_family("JetBrains Mono").text_color(t.dim).truncate().child(agent.command)),
          ),
      )
      .when(agent.installed, (el) =>
        el.child(
          this.button(t, `bc-agent-tpl-${agent.key}`, "New template", (cx) => {
            const existing = this.tplState.templates.some((x) => x.name === agent.key);
            this.openTemplateEditor(
              {
                name: existing ? `${agent.key}-custom` : agent.key,
                command: agent.command,
                description: `${agent.name} template`,
                body: "",
                originalName: null,
              },
              cx,
            );
          }),
        ),
      );
  },

  templatesPage(t) {
    const st = this.tplState;
    return v_flex()
      .gap(S.sectionGap)
      .child(
        v_flex()
          .gap(S.titleDescGap)
          .child(
            h_flex()
              .h(S.headerRow)
              .px(S.headingIndent)
              .gap(8)
              .items_center()
              .child(div().flex_1().min_w(0).text_size(15).font_semibold().text_color(t.foreground).child("Agents & templates"))
              .child(this.iconButton(t, "bc-tpl-refresh", "arrows-clockwise", "Refresh agents & templates", (cx) => this.refreshTemplates(cx)))
              .child(this.iconButton(t, "bc-close", "x", "Close (Esc)", () => this.dismiss())),
          )
          .child(
            div()
              .px(S.headingIndent)
              .text_size(12.5)
              .text_color(t.dim)
              .child(st.dir ? `Templates in ${st.dir}` : "Manage herdr-core agent launch templates."),
          ),
      )
      .when(Boolean(st.editing), (el) => el.child(this.templateEditorCard(t)))
      .child(
        v_flex()
          .gap(S.sectionTitleGap)
          .child(
            h_flex()
              .px(S.headingIndent)
              .items_center()
              .child(div().flex_1().text_size(S.sectionTitle).font_medium().text_color(t.muted).child("Templates"))
              .child(
                this.button(t, "bc-tpl-new", "New template", (cx) =>
                  this.openTemplateEditor({ name: "", command: "", description: "", body: "", originalName: null }, cx),
                ),
              ),
          )
          .child(
            v_flex()
              .rounded(S.cardRadius)
              .border_1()
              .border_color(t.border)
              .bg(t.popover)
              .when(!st.loaded && st.loading, (el) => el.child(div().p(S.rowPadX).text_size(13).text_color(t.dim).child("Loading…")))
              .when(st.loaded && st.templates.length === 0, (el) => el.child(div().p(S.rowPadX).text_size(13).text_color(t.dim).child("No templates yet.")))
              .when(st.templates.length > 0, (el) => el.children(st.templates.map((tpl, i) => this.templateRow(t, tpl, i === st.templates.length - 1)))),
          ),
      )
      .child(
        v_flex()
          .gap(S.sectionTitleGap)
          .child(div().px(S.headingIndent).text_size(S.sectionTitle).font_medium().text_color(t.muted).child("Detected agents"))
          .child(
            v_flex()
              .rounded(S.cardRadius)
              .border_1()
              .border_color(t.border)
              .bg(t.popover)
              .when(!st.loaded && st.loading, (el) => el.child(div().p(S.rowPadX).text_size(13).text_color(t.dim).child("Detecting agents…")))
              .when(st.loaded && st.agents.length === 0, (el) =>
                el.child(div().p(S.rowPadX).text_size(13).text_color(t.dim).child("No agents configured in Herdr.")),
              )
              .when(st.agents.length > 0, (el) => el.children(st.agents.map((a, i) => this.agentRow(t, a, i === st.agents.length - 1)))),
          ),
      );
  },
};
