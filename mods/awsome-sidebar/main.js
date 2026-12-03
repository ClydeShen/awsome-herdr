import { View } from "gpui-kit";
import { props } from "herdr";
import { Spaces } from "./views/spaces.js";
import { Agents } from "./views/agents.js";
import { Footer } from "./views/footer.js";
import { Brand } from "./views/brand.js";

const PARTS = { agents: Agents, footer: Footer, brand: Brand };

export default class AwsomeSidebar extends View {
  init(given, cx) {
    const Part = PARTS[props()?.view] ?? Spaces;
    this.part = new Part();
    this.part.init?.(given, cx);
  }

  close(cx) {
    return this.part?.close?.(cx);
  }

  render(cx) {
    return this.part.render(cx);
  }
}
