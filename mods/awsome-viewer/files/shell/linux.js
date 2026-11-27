// Linux: the POSIX copies and cleanup, with its own editor lookup; Spotlight is macOS only.
import { posix } from "./posix.js";

// --- Editor detection ---
// One sh process looks up each editor's commands (`bins`) on PATH; first hit wins.
// Emits name\0path\0 pairs, like the Windows probe. Arguments are name, then the
// editor's commands separated by spaces; only an absolute path counts as found, so a
// shell function or alias of the same name doesn't. Always exits 0.
const DETECT_EDITORS_SH = `while [ $# -ge 2 ]; do
  for b in $2; do p=$(command -v "$b" 2>/dev/null) && case $p in /*) printf '%s\\0%s\\0' "$1" "$p"; break;; esac; done
  shift 2
done
exit 0`;

const EDITOR_COMMAND = /^[A-Za-z0-9_][A-Za-z0-9._+-]*$/;

export const linux = {
  ...posix,
  // editor.exe is the path the lookup found.
  openInEditor: (editor, path) => ({ program: editor.exe, args: [path] }),
  detectEditors: (editors) => {
    const pairs = editors.flatMap((e) => {
      const bins = (Array.isArray(e?.bins) ? e.bins : []).filter((b) => typeof b === "string" && EDITOR_COMMAND.test(b));
      return e?.name && bins.length ? [String(e.name), bins.join(" ")] : [];
    });
    return { kind: "single", program: "sh", args: ["-c", DETECT_EDITORS_SH, "editors", ...pairs] };
  },
};
