import { appHome, checking, notify, readTextFile, setShared, shared } from "herdr";
import { withRequest } from "../request-queue.js";

const ICON = (name) => `mods/awsome-statusline/icons/${name}.svg`;
const CHANGES_REQUESTS = "awsome-changes.requests";

export const branchWidget = {
  id: "branch",
  name: "Branch",
  init(state, cx) {
    state.hasChanges = false;
    if (checking()) return;
    cx.spawn(async (cx) => {
      state.hasChanges = Boolean(await readTextFile(`${appHome()}/mods/awsome-changes/mod.json`).catch(() => null));
      cx.notify();
    });
  },
  read({ focus, state }) {
    const branch = focus.branch;
    if (!branch) return null;
    return {
      icon: ICON("branch"),
      text: branch,
      tip: state.hasChanges ? `${branch}, Checkout branch…` : `${branch}, Copy branch name`,
      onClick: state.hasChanges
        ? () => setShared(CHANGES_REQUESTS, withRequest(shared(CHANGES_REQUESTS), "awsome-statusline", { kind: "checkout" }))
        : (cx) => {
            cx.write_to_clipboard(branch);
            notify({ title: "Copied branch", body: branch, timeout: 1500 });
          },
    };
  },
};
