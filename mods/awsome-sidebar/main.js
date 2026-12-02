import { View } from "gpui-kit";
import { props } from "herdr";
import { Spaces } from "./views/spaces.js";
import { Agents } from "./views/agents.js";
import { Footer } from "./views/footer.js";

const PARTS = { agents: Agents, footer: Footer };

export default class AwsomeSidebar extends View {
  init(given, cx) {
    const Part = PARTS[props()?.view] ?? Spaces;
    this.part = new Part();
    this.part.init(given, cx);
  }

  close(cx) {
    return this.part?.close?.(cx);
  }

  render(cx) {
    return this.part.render(cx);
  }
}
