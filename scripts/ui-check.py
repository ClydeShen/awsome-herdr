#!/usr/bin/env python3
"""UI rules for the awsome-* mods, checked by program instead of by memory.

Each check guards a mistake that was actually made (.agents/rules/). Run it:
  python scripts/ui-check.py            all checks, exit 1 on a failure
  python scripts/ui-check.py --hook     as a Claude Code PostToolUse hook (reads the edited
                                        file from stdin; exit 2 sends the failures back)
  python scripts/ui-check.py --baseline record today's hard-coded colors as the baseline (C4)

Standard library only. Paths are relative to the repository root.
"""
import json
import math
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
SHARED = ["file-icons.js", "settings.js", "syntax.js", "menu.js", "key-caption.js", "confirm.js", "git-status.js", "trash.js", "lru.js", "later.js", "request-queue.js", "hscroll.js", "layout.js", "agent-send.js", "host-os.js", "wheel-zoom.js"]
BASELINE = P("scripts", "ui-check-baseline.json")
CJK = re.compile(r"[　-〿㐀-䶿一-鿿＀-￯]")

failures = []


def fail(check, lesson, msg, fix):
    failures.append(f"[{check}] {msg}\n      lesson {lesson} - fix: {fix}")


def load(*path):
    with open(P(*path), encoding="utf-8") as f:
        return json.load(f)


# ── colors ─────────────────────────────────────────────────────────────────────
def oklch_hex(s):
    """oklch(L C H [/ A%]) -> #rrggbb or #rrggbbaa (sRGB, CSS Color 4)."""
    m = re.match(r"oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:/\s*([\d.]+)%)?\s*\)", s)
    L, C, H = float(m[1]), float(m[2]), float(m[3])
    a = C * math.cos(math.radians(H)); b = C * math.sin(math.radians(H))
    l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s_ = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
    rgb = [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
           -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
           -0.0041960863 * l_ - 0.7034186147 * m_ + 1.7076147010 * s_]
    enc = lambda v: 12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055
    out = "#" + "".join("%02x" % round(max(0, min(1, enc(v))) * 255) for v in rgb)
    if m[4] is not None:
        out += "%02x" % round(float(m[4]) / 100 * 255)
    return out


def rgba(h):
    h = h.lstrip("#")
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)], (int(h[6:8], 16) / 255 if len(h) == 8 else 1.0)


def over(fg, bg, a):
    return [fg[i] * a + bg[i] * (1 - a) for i in range(3)]


def lum(c):
    f = lambda v: (v / 255) / 12.92 if v / 255 <= 0.03928 else (((v / 255) + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])


def ratio(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def theme_value(theme, key):
    if key.startswith("colors."):
        return theme["colors"].get(key[7:])
    if key.startswith("ansi."):
        return theme["ansi"][int(key[5:])]
    return theme.get(key)


def c1_sources():
    """Every theme color comes from shadcn/ui or Apple (or a stated rule) and matches it."""
    src = load("config", "themes", "sources.json")
    for mode in ("light", "dark"):
        theme = load("config", "themes", f"awsome-{mode}.json")
        listed = set(src[mode])
        have = {"background", "foreground", "selection", "cursor"} | {f"colors.{k}" for k in theme["colors"]} | {f"ansi.{i}" for i in range(len(theme["ansi"]))}
        for key in sorted(have - listed):
            fail("C1", "L1", f"awsome-{mode}: {key} = {theme_value(theme, key)} has no source in config/themes/sources.json",
                 "take the value from shadcn/ui or Apple and register it; never tune a color by hand")
        for key, s in src[mode].items():
            got = (theme_value(theme, key) or "").lower()
            if "oklch" in s:
                want = oklch_hex(s["oklch"])
            elif "rgb" in s:
                want = s["rgb"].lower()
            else:
                want = (s.get("value") or got).lower()
            if got != want:
                fail("C1", "L1", f"awsome-{mode}: {key} is {got}, its source ({s.get('shadcn') or s.get('apple') or s.get('derived')}) gives {want}",
                     "use the source value, or change the source in sources.json with its origin")


def c2_contrast():
    """Text tokens on real backgrounds, plain and under hover/selected, both themes."""
    tok = load("design", "tokens.json")
    need, need_hot, need_bar = (tok["contrast"]["values"][k] for k in ("text", "textOnHoverOrSelected", "indicator"))
    texts = ["foreground", "muted", "accent", "working", "blocked", "done"]
    for mode in ("light", "dark"):
        th = load("config", "themes", f"awsome-{mode}.json"); c = th["colors"]
        plain = {k: rgba(c[k])[0] for k in ("surface", "chrome", "popover")}
        hot = {}
        for base in ("surface", "chrome"):
            for o in ("hover", "selected"):
                col, a = rgba(c[o]); hot[f"{base}+{o}"] = over(col, plain[base], a)
        named = [(k, c[k]) for k in texts] + [(f"ansi{i}", th["ansi"][i]) for i in range(1, 7)]
        for name, val in named:
            for bname, bg in plain.items():
                r = ratio(rgba(val)[0], bg)
                if r < need:
                    fail("C2", "L3", f"awsome-{mode}: {name} on {bname} is {r:.2f}:1 (needs {need})", "pick another source value; do not darken by hand")
            for bname, bg in hot.items():
                r = ratio(rgba(val)[0], bg)
                if r < need_hot:
                    fail("C2", "L3", f"awsome-{mode}: {name} on {bname} is {r:.2f}:1 (needs {need_hot} under hover/selected)", "pick another source value")
        r = ratio(rgba(c["accent"])[0], plain["chrome"])
        if r < need_bar:
            fail("C2", "L3", f"awsome-{mode}: the current-item bar (accent on chrome) is {r:.2f}:1 (needs {need_bar})", "use an accent that stands off the sidebar")
        tint = tok["label"]["tint"][mode]
        for hue in tok["label"]["hues"]:
            row = over(rgba(hue)[0], plain["chrome"], tint)
            r = ratio(rgba(c["muted"])[0], row)
            if r < need:
                fail("C2", "L3", f"awsome-{mode}: muted on a {tint:.0%} {hue} space row is {r:.2f}:1 (needs {need})", "lower label.tint in design/tokens.json")
            col, a = rgba(c["selected"])
            r = ratio(rgba(c["muted"])[0], over(col, row, a))
            if r < need_hot:
                fail("C2", "L3", f"awsome-{mode}: muted on a selected {tint:.0%} {hue} space row is {r:.2f}:1 (needs {need_hot})", "lower label.tint in design/tokens.json")


# ── layout ─────────────────────────────────────────────────────────────────────
def find(node, ident):
    if isinstance(node, dict):
        if node.get("id") == ident:
            return node
        for ch in node.get("children", []):
            hit = find(ch, ident)
            if hit:
                return hit
    return None


def c3_layout():
    """Invisible alignment lines and one gap / one radius across the awsome layout."""
    v = load("design", "tokens.json")["layout"]["values"]
    L = load("config", "layouts", "awsome.json")
    px = lambda ident: (find(L, ident) or {}).get("size", {}).get("px")
    checks = [
        (px("sidebar-footer") == px("status") == v["bar"], f"sidebar footer ({px('sidebar-footer')}) and status bar ({px('status')}) must both be {v['bar']}px so their top lines meet"),
        (px("brand") == (px("tabs") or 0) + (find(L, "work-body") or {}).get("padding", -1), f"brand height ({px('brand')}) must equal tab bar ({px('tabs')}) + work-body padding, so the card tops line up with the sidebar"),
        ((find(L, "work-body") or {}).get("padding") == (find(L, "work-body") or {}).get("gap") == v["gap"], f"work-body padding and gap must both be {v['gap']}px"),
        ((find(L, "main") or {}).get("content", {}).get("pane", {}).get("gap") == v["gap"], f"terminal pane gap must be {v['gap']}px"),
        ((find(L, "panel") or {}).get("radius") == (find(L, "main") or {}).get("content", {}).get("pane", {}).get("radius") == v["cardRadius"], f"Files/Changes card and terminal panes must share radius {v['cardRadius']}"),
    ]
    bv = load("design", "tokens.json").get("sidebar", {}).get("values", {})
    if "chevronSlot" in bv:
        checks += [
            (bv["chevronSlot"] == bv["icon"], "sidebar: a group's chevron slot must be as wide as a space's icon, so the chevron sits on the icon column"),
            (bv["groupRadius"] == bv["radius"], "sidebar: a group block must have a row's radius, so a selected first or last row meets its corners"),
            (bv["groupGap"] == 2 * bv["rowGap"], "sidebar: groups stand 8 apart (SidebarGroup p-2), twice the row gap"),
        ]
    tk = load("design", "tokens.json")
    pv, mv = tk.get("picker", {}).get("values"), tk["menu"]["values"]
    if pv:
        icons = tk["picker"].get("icons", [])
        checks += [
            (pv["pad"] == mv["pad"] and pv["radius"] == mv["radius"] and pv["sep"] == mv["sep"], "picker: pad, radius and separator must be the menu's (one family, L12)"),
            (pv["cell"] == mv["row"] and pv["cellRadius"] == mv["itemRadius"], "picker: a cell is a menu row high with a menu item's radius"),
            (pv["cellGap"] == 0, "picker: cells touch like menu rows; no gaps"),
            (pv["swatch"] == pv["icon"] == mv["icon"], "picker: color dots are as big as the icons"),
            (pv["swatch"] + 2 * (pv["ringGap"] + pv["ring"]) <= pv["cell"], "picker: the current color's ring must fit inside its cell"),
            (len(icons) == pv["columns"] * pv["iconRows"], f"picker: the icon list in design/tokens.json has {len(icons)} icons; it must fill whole rows of the grid ({pv['columns']} x {pv['iconRows']}), no empty cells"),
            (all(os.path.exists(P("mods", "awsome-icons", "ui", n + ".svg")) for n in icons), "picker: every listed icon must exist in mods/awsome-icons/ui"),
        ]
    sv = load("design", "tokens.json").get("settings", {}).get("values", {})
    if sv:
        checks += [
            (sv["headingIndent"] == sv["rowPadX"], f"settings: headings start at {sv['headingIndent']} but row text at {sv['rowPadX']} from the card edge; they must share one line"),
            (sv["navInset"] + sv["navLabel"] / 2 == sv["pagePadY"] + sv["headerRow"] / 2, "settings: the nav's first label and the page title must share one centre line"),
            (sv["resetSlot"] == sv["iconButton"], "settings: the reset slot must be as wide as an icon button, so every reset icon (and Reset all) shares one column"),
        ]
    for ok, msg in checks:
        if not ok:
            fail("C3", "L5", msg, "change config/layouts/awsome.json, or design/tokens.json layout first")
    c3_dead_focus(L)
    c3_list_ends()


def c3_dead_focus(layout):
    """A node's `focus` look only shows while a pane inside it has focus (Herdr AGENTS.md), so on
    a node with no `{ "tab": ... }` block inside it never shows (L23: the preview column)."""
    has_pane = lambda n: bool((n.get("content") or {}).get("tab")) or any(has_pane(c) for c in n.get("children", []))
    def walk(n):
        if "focus" in n and not has_pane(n):
            fail("C3", "L23", f"layout node '{n.get('id')}' has a focus look but no pane inside, so it never shows",
                 "draw the focus border in the mod (awsome-viewer's slotFrame), or remove the field")
        for c in n.get("children", []):
            walk(c)
    walk(layout)


# Scrolling regions in the two panels that are not lists (a file shown inside Files' panel).
LIST_END_EXEMPT = {"ft-md"}


def statement_after(code, at):
    """The rest of the expression that starts at `at`: up to a `;` at depth 0, or the `)` that
    closes the call it sits in."""
    depth = 0
    for i in range(at, len(code)):
        c = code[i]
        if c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
            if depth < 0:
                return code[at:i]
        elif c == ";" and depth == 0:
            return code[at:i]
    return code[at:]


def c3_list_ends():
    """Every scrolling list in Files and Changes ends with panel.end of space (§4.5b B4, L18)."""
    for rel in ("mods/awsome-changes/views/changes-list.js", "mods/awsome-changes/views/history-commits.js", "mods/awsome-changes/views/commit-details.js", "mods/awsome-filetree/main.js"):
        f = P(*rel.split("/"))
        if not os.path.isfile(f):
            continue
        code = strip_comments(open(f, encoding="utf-8").read())
        for m in re.finditer(r"""v_virtual_list\(\s*["'`]([\w-]+)|\.id\(\s*[`"']([\w-]+)[^)]*\)((?:(?!\.id\().)*?)\.overflow_y_scrollbar\(\)""", code, re.S):
            name = m[1] or m[2]
            if name in LIST_END_EXEMPT:
                continue
            start = m.start() if m[1] else code.rfind("return", 0, m.start()) if code.rfind("return", 0, m.start()) > code.rfind(";", 0, m.start()) else m.start()
            if "P.end" not in statement_after(code, start):
                line = code[: m.start()].count("\n") + 1
                fail("C3", "L18", f"{rel}:{line} the scrolling list {name!r} has no panel.end space after its last row",
                     "end it with P.end (pb, a last spacer item, or a closing div) so the end reads as the end")


# ── code ───────────────────────────────────────────────────────────────────────
def mod_js():
    for mod in sorted(os.listdir(P("mods"))):
        base = P("mods", mod)
        if not os.path.isdir(base):
            continue
        for dirpath, dirs, files in os.walk(base):
            dirs[:] = [d for d in dirs if not d.startswith(".")]
            for f in files:
                if f.endswith(".js") and not f.startswith("gpui-kit"):
                    full = os.path.join(dirpath, f)
                    yield os.path.relpath(full, ROOT).replace("\\", "/"), open(full, encoding="utf-8").read()


def strip_comments(src):
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return "\n".join(re.sub(r"(^|[^:\"'`])//.*$", r"\1", line) for line in src.split("\n"))


HEX = re.compile(r"""["'`]#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})["'`]""")


def hex_counts():
    return {path: n for path, src in mod_js() if (n := len(HEX.findall(strip_comments(src))))}


def c4_no_new_hex():
    """No new hard-coded colors in mod code; the baseline may only shrink."""
    base = json.load(open(BASELINE, encoding="utf-8")) if os.path.exists(BASELINE) else {}
    for path, n in hex_counts().items():
        if n > base.get(path, 0):
            fail("C4", "L1", f"{path} has {n} hard-coded colors (baseline {base.get(path, 0)})", "use a theme() token; if a color has no token, add it to the theme with a source")
    # §2.2: text buttons have one look (raised, input border); `solid` draws a black button in the
    # light theme, which the user rejected (2026-11-26, lesson L13).
    for path, src in mod_js():
        code = strip_comments(src)
        for m in re.finditer(r"\bt\.solid(?:_foreground)?\b", code):
            line = code[: m.start()].count("\n") + 1
            fail("C4", "L13", f"{path}:{line} uses theme().solid for a button", "use the §2.2 text button: raised background, 1px input border, foreground text (danger: blocked)")


def c5_shared():
    """Shared files stay byte-identical in every mod that carries them."""
    for name in SHARED:
        copies = {}
        for mod in sorted(os.listdir(P("mods"))):
            f = P("mods", mod, name)
            if os.path.isfile(f):
                copies[f"mods/{mod}/{name}"] = open(f, "rb").read()
        if len(set(copies.values())) > 1:
            groups = {}
            for path, data in copies.items():
                groups.setdefault(data, []).append(path)
            fail("C5", "L4", f"{name} differs between copies: " + " | ".join(", ".join(g) for g in groups.values()), "edit one copy and copy it over the others")


def c6_english():
    """Mod JS files are English-only: no Chinese or Japanese characters in strings or comments."""
    for path, src in mod_js():
        for i, line in enumerate(src.split("\n"), 1):
            if CJK.search(line):
                fail("C6", "L4", f"{path}:{i} has non-English CJK text", "write all mod code, strings, and comments in English")


PROPER = {"File", "Explorer", "Finder", "Recycle", "Bin", "Git", "GitHub", "Herdr", "PowerShell", "Windows", "WSL", "Command", "Prompt",
          "Bash", "Claude", "Codex", "Gemini", "Kiro", "macOS", "Linux", "Material", "Phosphor", "Ubuntu", "Debian", "Trash", "HEAD", "PR",
          # Key names, as a tooltip's shortcut writes them (docs/ARCHITECTURE.md §2.5: "Up a folder (Ctrl+Alt+Backspace)").
          "Esc", "Ctrl", "Alt", "Shift", "Enter", "Backspace", "Tab", "Cmd"}


def c7_menus():
    """Menu labels in sentence case; popups sized by menuHeight/confirmHeight, never by hand."""
    for path, src in mod_js():
        code = strip_comments(src)
        for m in re.finditer(r"""label:\s*"([^"]+)\"""", code):
            words = re.findall(r"[A-Za-z][\w'’]*", m[1].replace("Claude Code", "Claude"))
            bad = [w for w in words[1:] if w[0].isupper() and w not in PROPER and not w.isupper()]
            if bad:
                line = code[: m.start()].count("\n") + 1
                fail("C7", "L4", f"{path}:{line} menu label {m[1]!r} is not sentence case ({', '.join(bad)})", "capitalise only the first word and proper nouns (add real proper nouns to PROPER)")
        for m in re.finditer(r"openOverlay\(\{[^}]*kind:\s*\"popup\"[^}]*\}", code):
            if re.search(r"height:\s*[^,}]*\d\s*\*", m[0]) and "Height(" not in m[0]:
                line = code[: m.start()].count("\n") + 1
                fail("C7", "L2", f"{path}:{line} sizes a popup by hand", "use menuHeight(entries) / confirmHeight(...)")


ICON_ATTR = re.compile(r"""\bicon:\s*(?:UI\(\s*|ic\(\s*)?["'`](?:mods/awsome-icons/ui/)?([a-z0-9-]+)(?:\.svg)?["'`]""")
LABEL_ATTR = re.compile(r"""\blabel:\s*((?:[^,{}()]|\([^()]*\))*?)\s*(?:,|\}|$)""", re.S)


def icon_labels(code):
    """(icon, label) for every action icon: innermost objects (menu entries, on one line or wrapped over
    several by the formatter) and PaneButton({...}) calls that name both. A ternary label gives each of its words."""
    chunks = re.findall(r"\{[^{}]*\}", code) + re.findall(r"PaneButton\(\{(.*?)\}\)", code, re.S)
    seen = set()
    for c in chunks:
        i, l = ICON_ATTR.search(c), LABEL_ATTR.search(c)
        if i and l:
            for s in STRING.findall(l.group(1)):
                if (i[1], s[1]) not in seen:
                    seen.add((i[1], s[1]))
                    yield i[1], s[1]


def c8_icons():
    """Every UI("name") / ic("name") icon exists in awsome-icons/ui, and every action icon keeps the
    one meaning design/icons.json gives it (L16)."""
    have = {f[:-4] for f in os.listdir(P("mods", "awsome-icons", "ui")) if f.endswith(".svg")}
    registry = load("design", "icons.json")["icons"]
    for path, src in mod_js():
        code = strip_comments(src)
        for m in re.finditer(r"""\b(?:UI|ic)\(\s*["'`]([a-z0-9-]+)["'`]""", code):
            if m[1] not in have:
                fail("C8", "L4", f"{path} uses icon {m[1]!r}, which is not in mods/awsome-icons/ui", "download it from phosphor-icons/core (regular) into awsome-icons/ui")
        for icon, label in icon_labels(code):
            entry = registry.get(icon)
            if entry is None:
                fail("C8", "L16", f"{path}: icon {icon!r} ({label!r}) has no meaning in design/icons.json", "register what the icon means; one icon, one meaning")
            elif label not in entry["labels"]:
                fail("C8", "L16", f"{path}: icon {icon!r} means {entry['meaning']!r}, but here it is {label!r}",
                     "use the icon whose meaning this is; if it really is the same meaning, add the label to design/icons.json")


def c9_tokens():
    """The shared menu/confirm constants match design/tokens.json."""
    tok = load("design", "tokens.json")
    picker = P("mods", "awsome-menu", "picker.js")
    if os.path.isfile(picker):
        code = open(picker, encoding="utf-8").read()
        listed = re.search(r"export const ICONS = \[([^\]]*)\]", code)
        got = re.findall(r'"([a-z-]+)"', listed[1]) if listed else []
        want = tok.get("picker", {}).get("icons", [])
        if got != want:
            fail("C9", "L2", f"mods/awsome-menu/picker.js ICONS differ from design/tokens.json picker.icons: {sorted(set(got) ^ set(want)) or 'order'}", "change design/tokens.json picker.icons first, then ICONS")
    for name, const, key in (("menu.js", "MENU", "menu"), ("confirm.js", "CONFIRM", "confirm"), ("picker.js", "PICKER", "picker")):
        for mod in sorted(os.listdir(P("mods"))):
            f = P("mods", mod, name)
            if not os.path.isfile(f):
                continue
            m = re.search(r"export const %s = \{([^}]*)\}" % const, open(f, encoding="utf-8").read())
            got = {k: float(v) for k, v in re.findall(r"(\w+):\s*([\d.]+)", m[1])} if m else {}
            want = {k: float(v) for k, v in tok[key]["values"].items()}
            if got != want:
                diff = sorted(set(got.items()) ^ set(want.items()))
                fail("C9", "L2", f"mods/{mod}/{name} {const} differs from design/tokens.json {key}: {diff}", "change design/tokens.json first (with its source), then the constant")
    # The panel frame Files and Changes share (docs/ARCHITECTURE.md §2.9) and the History graph
    # (§4.6a). The frame's values are the pane header's, the sidebar's and the confirm dialog's:
    # they stay equal, so neither panel can drift from the other (L15).
    for mod, rel, const, key in (("awsome-filetree", "look.js", "PANEL", "panel"),
                                 ("awsome-changes", "views/ui.js", "PANEL", "panel"),
                                 ("awsome-changes", "views/ui.js", "HISTORY", "history")):
        f = P("mods", mod, *rel.split("/"))
        if not os.path.isfile(f) or key not in tok:
            continue
        got = js_object(open(f, encoding="utf-8").read(), r"export const %s" % const) or {}
        want = tok[key]["values"]
        if got != want:
            diff = sorted(set(got.items()) ^ set(want.items()))
            fail("C9", "L2", f"mods/{mod}/{rel} {const} differs from design/tokens.json {key}: {diff}", "change design/tokens.json first (with its source), then the constant")
    if "panel" in tok:
        want = tok["panel"]["values"]
        same = {k: ("paneHeader", k) for k in ("px", "gap", "text", "icon", "pad", "radius", "groupGap", "separator")}
        same.update({"header": ("paneHeader", "height"), "list": ("sidebar", "row"), "button": ("confirm", "button"), "buttonRadius": ("confirm", "radius")})
        for k, (group, other) in same.items():
            if want.get(k) != tok[group]["values"][other]:
                fail("C9", "L15", f"design/tokens.json panel.{k} ({want.get(k)}) must equal {group}.{other} ({tok[group]['values'][other]})", "the panel frame reuses the pane header, sidebar and confirm values; change those instead")


def c10_way_back():
    """A menu never replaces itself with another menu: nested menus are submenus.

    A mod that keeps several popups declares which scopes are menus (`const MENUS = [...]`); then
    every place it opens its own mod is checked, wherever the call is written, and opening a menu
    scope fails. What a menu item opens that is not a menu (a picker, a confirmation) closes with
    Esc or a click outside, as in every app, so it is fine. A mod without MENUS falls back to the
    plain rule: no menu item opens its own mod.
    """
    for path, src in mod_js():
        code = strip_comments(src)
        if "menu.js" not in code:
            continue
        declared = re.search(r"const MENUS = \[([^\]]*)\]", code)
        if declared:
            menus = set(re.findall(r'"(\w+)"', declared[1]))
            for m in re.finditer(r"openOverlay\(\{\s*mod:\s*NAME(?![A-Za-z0-9_])", code):
                # The whole call, by matching parentheses (props may hold nested calls).
                depth, end = 0, m.start() + len("openOverlay")
                for end in range(end, len(code)):
                    depth += {"(": 1, ")": -1}.get(code[end], 0)
                    if depth == 0:
                        break
                call = code[m.start(): end + 1]
                scope = re.search(r'scope:\s*"(\w+)"', call)
                if scope is None or scope[1] in menus:
                    line = code[: m.start()].count(chr(10)) + 1
                    fail("C10", "L6", f"{path}:{line} opens {('menu ' + repr(scope[1])) if scope else 'its own mod without a scope'} over a menu, so there is no way back",
                         "give the item `submenu: [...]` so it opens beside the item (menu.js)")
            continue
        for m in re.finditer(r"run:\s*\([^)]*\)\s*=>\s*\{?\s*openOverlay\(\{\s*mod:\s*NAME(?![A-Za-z0-9_])", code):
            line = code[: m.start()].count(chr(10)) + 1
            fail("C10", "L6", f"{path}:{line} a menu item opens another copy of its own menu, so there is no way back",
                 "give the item `submenu: [...]` so it opens beside the item (menu.js)")


def c11_flows():
    """Every way in has a way out: each flow in design/flows.json goes back by every means it goes forward."""
    code_of = {}
    for path, src in mod_js():
        code_of.setdefault(path.split("/")[1], []).append(src)
    for f in load("design", "flows.json")["flows"]:
        fid, mod = f.get("id"), f.get("mod")
        fw, bk = f.get("forward", {}), f.get("back", {})
        for means in ("mouse", "keys"):
            if fw.get(means) and not bk.get(means):
                fail("C11", "L6", f"flow {fid} ({mod}): goes forward by {means} ({fw[means]}) but has no way back by {means}",
                     "add the way back (same means), build it, and list it in design/flows.json")
        src = "".join(code_of.get(mod, []))
        for side, part in (("forward", fw), ("back", bk)):
            for needle in part.get("code", []):
                if needle not in src:
                    fail("C11", "L6", f"flow {fid} ({mod}): {side} code {needle!r} is not in the mod", "build the step, or correct design/flows.json")


# Conventions written before L14 (2026-11-26) without a 'herdr' field. Only ever shrinks: fill the
# field when the panel is next touched and take the id out.
HERDR_BASELINE = {
    "key-recording", "submenu", "context-menu", "close-tab-middle-click", "folder-navigation",
    "confirm-dialog", "settings-page", "agent-menu", "agent-close-confirm", "inline-rename",
    "list-selection", "appearance-picker", "tab-groups", "drag-reorder",
}


def c12_conventions():
    """Each interaction names how two well-known apps do it, says what we do, and is really built."""
    code_of = {}
    for path, src in mod_js():
        code_of.setdefault(path.split("/")[1], []).append(src)
    for c in load("design", "conventions.json")["conventions"]:
        cid = c.get("id")
        refs = [r for r in c.get("references", []) if r.get("app") and r.get("behavior")]
        if len(refs) < 2:
            fail("C12", "L8", f"convention {cid}: names {len(refs)} reference app(s); two are needed",
                 "look up how two well-known apps do it and write it in design/conventions.json")
        if not c.get("ours"):
            fail("C12", "L8", f"convention {cid}: says nothing about what we do", "fill in 'ours'")
        # L14: Herdr comes first. Reuse its code; if the code can't be reused, reuse its look and
        # its patterns. Every interaction says which Herdr element it follows, or why none fits.
        if not c.get("herdr") and cid not in HERDR_BASELINE:
            fail("C12", "L14", f"convention {cid}: says nothing about Herdr's own way",
                 "write in 'herdr' which Herdr mod or element it reuses (code, or look and pattern), or 'none: <why>'")
        if c.get("planned"):
            continue
        for mod, needles in (c.get("code") or {}).items():
            src = "".join(code_of.get(mod, []))
            for needle in needles:
                if needle not in src:
                    fail("C12", "L8", f"convention {cid}: {needle!r} is not in {mod}", "build it as written, or correct design/conventions.json")


def js_object(src, name):
    """The object literal after `name = ` in JS source, as Python data (plain literals only)."""
    m = re.search(name + r"\s*=\s*\{", src)
    if not m:
        return None
    i, depth = m.end() - 1, 0
    for j in range(i, len(src)):
        depth += {"{": 1, "}": -1}.get(src[j], 0)
        if depth == 0:
            text = src[i:j + 1]
            break
    else:
        return None
    text = re.sub(r"([{,]\s*)([A-Za-z_]\w*)\s*:", r'\1"\2":', text)
    text = re.sub(r",(\s*[}\]])", r"\1", text)
    return json.loads(text)


def leaves(obj, prefix=""):
    out = {}
    for k, v in (obj or {}).items():
        key = f"{prefix}{k}"
        if isinstance(v, dict) and v:
            out.update(leaves(v, key + "."))
        else:
            out[key] = v
    return out


def schema_defaults(node, prefix=""):
    out = {}
    for k, v in ((node or {}).get("properties") or {}).items():
        key = f"{prefix}{k}"
        if "default" in v and v.get("type") != "object":
            out[key] = v["default"]
        out.update(schema_defaults(v, key + "."))
    return out


def key_specs(node, prefix=""):
    """[dotted key, spec] for every key setting (format "key" with an x-action) under a schema's settings."""
    out = []
    for k, v in ((node or {}).get("properties") or {}).items():
        key = f"{prefix}{k}"
        if v.get("format") == "key" and isinstance(v.get("x-action"), str):
            out.append((key, v))
        out.extend(key_specs(v, key + "."))
    return out


def c13_key_defaults():
    """A key setting's default is bound in config/keys.merge.json, its macOS default in keys.merge.macos.json,
    and the macOS file only names actions the shipped file binds (the installer replaces by action)."""
    shipped = load("config", "keys.merge.json")
    mac = load("config", "keys.merge.macos.json") if os.path.isfile(P("config", "keys.merge.macos.json")) else {}
    for mod in sorted(os.listdir(P("mods"))):
        if not os.path.isfile(P("mods", mod, "mod.schema.json")):
            continue
        for key, spec in key_specs(load("mods", mod, "mod.schema.json").get("properties", {}).get("settings")):
            section, action, default = spec.get("x-section") or "global", spec["x-action"], spec.get("default", "")
            binds = shipped.get(section, {})
            if default:
                found = binds.get(default)
                if found != action:
                    fail("C13", "L9", f"mods/{mod}: key {key} defaults to {default!r} in mod.schema.json but config/keys.merge.json {section} has {found!r}",
                         "make the default in mod.schema.json and the binding in config/keys.merge.json agree")
            else:
                bound = [k for k, a in binds.items() if a == action]
                if bound:
                    fail("C13", "L9", f"mods/{mod}: key {key} has no default in mod.schema.json but config/keys.merge.json {section} binds {bound[0]!r} to {action!r}",
                         "remove the binding from config/keys.merge.json, or give the setting its default")
            if "x-default-macos" in spec:
                want = spec["x-default-macos"]
                found = mac.get(section, {}).get(want)
                if found != action:
                    fail("C13", "L9", f"mods/{mod}: key {key} defaults to {want!r} on macOS in mod.schema.json but config/keys.merge.macos.json {section} has {found!r}",
                         "make x-default-macos in mod.schema.json and the binding in config/keys.merge.macos.json agree")
    for section, binds in mac.items():
        for key, action in binds.items():
            if action not in shipped.get(section, {}).values():
                fail("C13", "L9", f"config/keys.merge.macos.json {section}: {key} binds {action!r}, which config/keys.merge.json does not bind in {section}",
                     "bind the action in config/keys.merge.json first; the macOS file only replaces bindings of the same action")


def c13_defaults():
    """A mod's code defaults and the defaults its mod.schema.json promises are the same."""
    c13_key_defaults()
    for mod in sorted(os.listdir(P("mods"))):
        schema_path = P("mods", mod, "mod.schema.json")
        if not os.path.isfile(schema_path):
            continue
        sources = [src for path, src in mod_js() if path.startswith(f"mods/{mod}/") and "DEFAULT_SETTINGS = " in src]
        if not sources:
            continue
        try:
            code = leaves(js_object(strip_comments(sources[0]), "DEFAULT_SETTINGS"))
        except Exception as e:
            fail("C13", "L9", f"mods/{mod}: could not read DEFAULT_SETTINGS ({e})", "keep DEFAULT_SETTINGS a plain object literal")
            continue
        promised = schema_defaults(load("mods", mod, "mod.schema.json").get("properties", {}).get("settings"))
        for key, want in promised.items():
            if key in code and code[key] != want:
                fail("C13", "L9", f"mods/{mod}: setting {key} defaults to {code[key]!r} in code but {want!r} in mod.schema.json",
                     "make them the same; the code's value is what really happens")


LONG_TEXT = 60
TEXT_BASELINE = P("scripts", "ui-text-baseline.json")
STRING = re.compile(r"""(["'`])((?:\\.|(?!\1).)*)\1""")


def long_texts():
    """Every string that reads like an English sentence and is longer than LONG_TEXT, wherever it
    sits (a child, a tooltip, a variable, a ternary): capital first, five words or more, no paths."""
    out = {}
    for path, src in mod_js():
        for m in STRING.finditer(strip_comments(src)):
            text = m.group(2)
            words = len(text.split())
            # A sentence, not a label: longer than LONG_TEXT, or seven words or more.
            if not text[:1].isupper() or words < 5 or (len(text) <= LONG_TEXT and words < 7):
                continue
            if chr(92) in text or "${" in text or "/" in text.split()[0] or text.upper() == text:
                continue  # a path, a registry key, built text, or a keyword list (syntax.js)
            out.setdefault(path, []).append(text)
    return out


def c14_restraint():
    """Long interface text is reviewed: a new sentence over 60 characters must be cut or listed.
    A tooltip never repeats what its element already shows (L20)."""
    base = json.load(open(TEXT_BASELINE, encoding="utf-8")) if os.path.exists(TEXT_BASELINE) else {}
    for path, texts in long_texts().items():
        for text in texts:
            if text not in base.get(path, []):
                fail("C14", "L10", f"{path}: long interface text ({len(text)} chars): {text[:70]!r}",
                     "say it shorter, or not at all if the layout already says it (2.1 restraint); a text that must stay goes into scripts/ui-text-baseline.json with the user's OK")
    for path, src in mod_js():
        code = strip_comments(src)
        for m in re.finditer(r"\.tooltip\(\s*([A-Za-z_][\w.?]*)\s*\)", code):
            expr = m[1]
            # Inside .when(cut-off, (el) => el.tooltip(x)): shown only when the text is cut off.
            if re.search(r"=>\s*\w+\s*$", code[max(0, m.start() - 40): m.start()]):
                continue
            around = code[max(0, m.start() - 300): m.end() + 300]
            if re.search(r"\.child\(\s*%s\s*\)" % re.escape(expr), around) and expr not in TOOLTIP_REPEAT_BASELINE.get(path, []):
                line = code[: m.start()].count("\n") + 1
                fail("C14", "L20", f"{path}:{line} the tooltip repeats what the element shows ({expr})",
                     "a tooltip says only what the row doesn't: status in words, facts with no place on the row, the full text only when it is cut off")


# Tooltips allowed to repeat their element's text unconditionally. Empty since 2026-11-26 (the
# sidebar's and tab bar's five now show only when cut off); keep it empty.
TOOLTIP_REPEAT_BASELINE = {}


# L22: one Git status system. Its letters, colour tokens, words and weights live only in
# git-status.js (identical copies, C5); any other definition is a second system drifting apart.
GIT_STATUS_NAMES = r"STATUS_COLOR|STATUS_WORD|statusColor|markColor|StatusLetter|gitColor|gitLetter|GIT_WORD|weightier|gitBucket"
GIT_STATUS_DEF = re.compile(r"\b(?:const|let|var|function)\s+(?:" + GIT_STATUS_NAMES + r")\b")
GIT_STATUS_TOKEN = re.compile(r"""(?:\b[MADRCU]|["']\?["'])\s*:\s*["']ansi\d["']|===\s*["'][MADRCU?]["']\s*\?\s*t\.ansi\d""")
# A weight table keyed by Git letters ({ U: 4, D: 3, … } or { "?": 1, A: 2, … }); other rankings
# (the sidebar's agent states) have word keys and pass.
GIT_STATUS_WEIGHT = re.compile(r"""\{\s*(?:["']\?["']|[MADRCU])\s*:\s*\d""")


def c15_git_status():
    """Git status letters, colours, words and weights come only from git-status.js (L22)."""
    for path, src in mod_js():
        if path.endswith("/git-status.js"):
            continue
        code = strip_comments(src)
        for rx, what in ((GIT_STATUS_DEF, "defines its own Git status mapping"), (GIT_STATUS_TOKEN, "maps a Git status to a colour itself"), (GIT_STATUS_WEIGHT, "ranks Git statuses itself")):
            for m in rx.finditer(code):
                line = code[: m.start()].count("\n") + 1
                fail("C15", "L22", f"{path}:{line} {what}: {m[0]!r}", "import gitLetter / gitColor / GIT_WORD / weightier / gitBucket from the mod's git-status.js")


# L24: only awsome-changes writes to Git (it stages, commits and discards); every other mod reads
# (docs/ARCHITECTURE.md section 4.0).
GIT_WRITE_SUBCOMMANDS = {"add", "commit", "reset", "restore", "checkout", "switch", "stash", "update-ref", "apply", "rm", "mv", "clean", "push", "pull", "merge", "rebase", "cherry-pick", "revert", "tag", "worktree", "gc"}
GIT_CALL = re.compile(r"""(?:exec\(\s*["']git["']\s*,|\b(?:git|g)\()\s*\[([^\]]*)\]""")


def c16_git_writes():
    """Only awsome-changes writes to Git; every other mod reads (docs/ARCHITECTURE.md section 4.0, L24)."""
    for path, src in mod_js():
        if path.replace("\\", "/").startswith("mods/awsome-changes/"):
            continue
        code = strip_comments(src)
        for m in GIT_CALL.finditer(code):
            # Drop options and the value of -c (a config setting) and -C (a folder), keep the subcommand.
            rest, after_c = [], False
            for tok in re.findall(r"""["']([^"']*)["']""", m[1]):
                if after_c:
                    after_c = False
                    continue
                if tok in ("-c", "-C"):
                    after_c = True
                    continue
                if not tok.startswith("-"):
                    rest.append(tok)
            if rest and rest[0] in GIT_WRITE_SUBCOMMANDS:
                line = code[: m.start()].count("\n") + 1
                fail("C16", "L24", f"{path}:{line} runs `git {rest[0]}`, which writes; only awsome-changes writes Git",
                     "move it into awsome-changes, or read instead (docs/ARCHITECTURE.md section 4.0)")


# herdr-api.md: a timer's or an event's cx is not valid after an await ("cx is no longer valid").
# An async timer callback is exactly that mistake; put the awaiting part in cx.spawn(async (cx) => ...).
ASYNC_TIMER = re.compile(r"""\.timer\.(?:after|every)\([^,()]+,\s*async\b""")


def c17_async_timer():
    """A timer callback is never async: its cx dies at the first await (herdr-api.md)."""
    for path, src in mod_js():
        code = strip_comments(src)
        for m in ASYNC_TIMER.finditer(code):
            line = code[: m.start()].count("\n") + 1
            fail("C17", "herdr-api.md", f"{path}:{line} has an async timer callback; its cx is invalid after the first await",
                 "keep the callback synchronous and run the awaiting part in cx.spawn(async (cx) => ...)")


# docs/ARCHITECTURE.md 4.0 ("one owner writes"): a shared key is written only by the mod in its prefix.
# Another mod asks through the owner's request table "<owner>.requests" (its own entry only). Herdr's own
# keys that awsome-sidebar took over from Herdr's spaces / agents mods are written by awsome-sidebar alone.
HERDR_KEYS_OWNER = {"space.colors": "awsome-sidebar", "sidebar.width": "awsome-sidebar", "sidebar.collapsed": "awsome-sidebar",
                    "agents.sort": "awsome-sidebar", "spaces.sort": "awsome-sidebar"}
SHARED_MAPS = {"mod-icons", "pane-heads"}  # cross-author maps (pane-header CONTRACT.md v1, munza/herdr-mods): each mod writes its own entry, names kept
SET_SHARED_KEY = re.compile(r"""setShared\(\s*["']([A-Za-z0-9._-]+)["']""")


def c18_one_writer():
    """Each shared key has one writer: its owner (docs/ARCHITECTURE.md 4.0)."""
    for path, src in mod_js():
        mod = path.replace("\\", "/").split("/")[1]
        code = strip_comments(src)
        for m in SET_SHARED_KEY.finditer(code):
            key = m[1]
            if key in SHARED_MAPS or key.startswith(mod + "."):
                continue
            owner = HERDR_KEYS_OWNER.get(key)
            if owner == mod:
                continue
            if key.startswith("awsome-") and key.endswith(".requests"):
                continue
            line = code[: m.start()].count("\n") + 1
            fail("C18", "L24", f"{path}:{line} writes shared key {key!r}, which {owner or key.split('.')[0]} owns",
                 "ask the owner through its <owner>.requests table (your own entry only), docs/ARCHITECTURE.md 4.0")


# E1: a CR byte in a text file means the file was written with CRLF (Python text mode, a heredoc, or an
# editor). Read as bytes, so the universal-newline translation of text mode cannot hide it.
BINARY_EXT = (".png", ".jpg", ".jpeg", ".gif", ".ico", ".webp", ".woff", ".woff2", ".ttf", ".otf", ".eot", ".pdf", ".zip", ".gz", ".icns", ".bin", ".mp4", ".webm")
# oxfmt formats these and owns their line endings (.oxfmtrc.json endOfLine lf, checked by npm run lint).
OXFMT_EXT = (".js", ".mjs", ".cjs", ".json", ".jsonc")


def c19_line_endings():
    """Every tracked text file is written with LF only (E1). oxfmt owns the JS and JSON files."""
    listed = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout.decode("utf-8", "replace")
    for rel in listed.split("\0"):
        if not rel or rel.lower().endswith(BINARY_EXT + OXFMT_EXT) or not os.path.isfile(P(rel)):
            continue
        with open(P(rel), "rb") as f:
            if b"\r" in f.read():
                fail("C19", "E1", f"{rel} has CR bytes (CRLF line endings)",
                     "write LF (Edit/Write tools; Python: open(..., 'wb') with .encode(), or newline='\\n')")


# herdr-api.md pitfall: a row rendered by a virtual list may not register a handler; Herdr throws there and the
# whole list draws nothing, with no error in `herdr-app status`. The list's own on_item_click / on_item_secondary_click
# (chained after the call) are the right way.
VLIST_CALL = re.compile(r"(?<![\w$.])(?:v_virtual_list|uniform_list|list)\s*\(")
ROW_HANDLER = re.compile(r"\.(on_click|on_mouse_down|on_mouse_up|on_mouse_move|on_hover|on_key_down|on_scroll_wheel|on_drag|on_drop)\s*\(")
ROW_THIS_CALL = re.compile(r"(?<![\w$])this\.(\w+)\s*\(")


def mask(src):
    """Same length as src, with comments, string text and template text blanked (newlines kept), so that
    brackets and calls can be matched by counting. Code inside a template's ${...} is kept."""
    out = list(src)
    n = len(src)
    stack = []  # "{" for a code brace, "$" for a ${ inside a template

    def blank(a, b):
        for k in range(a, b):
            if out[k] != "\n":
                out[k] = " "

    def template_text(j):  # j is just after a backtick or after the } that closes a ${
        start = j
        while j < n:
            if src[j] == "\\":
                j += 2
            elif src[j] == "`":
                blank(start, j)
                return j + 1
            elif src.startswith("${", j):
                blank(start, j)
                stack.append("$")
                return j + 2
            else:
                j += 1
        blank(start, n)
        return n

    i = 0
    while i < n:
        c = src[i]
        if src.startswith("//", i):
            j = src.find("\n", i)
            j = n if j < 0 else j
            blank(i, j)
            i = j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            j = n if j < 0 else j + 2
            blank(i, j)
            i = j
        elif c in "\"'":
            j = i + 1
            while j < n and src[j] != c and src[j] != "\n":
                j += 2 if src[j] == "\\" else 1
            blank(i + 1, j)
            i = j + 1
        elif c == "`":
            i = template_text(i + 1)
        elif c == "{":
            stack.append("{")
            i += 1
        elif c == "}":
            i = template_text(i + 1) if stack and stack.pop() == "$" else i + 1
        else:
            i += 1
    return "".join(out)


def match_close(code, i, open_c, close_c):
    """Index of the bracket that closes the one at code[i] (code is masked, so only real brackets count)."""
    depth = 0
    for j in range(i, len(code)):
        if code[j] == open_c:
            depth += 1
        elif code[j] == close_c:
            depth -= 1
            if depth == 0:
                return j
    return len(code)


def method_spans(code, name):
    """(start, end) of each `name(...) { ... }` definition at the start of a line (a method, not a call)."""
    for m in re.finditer(r"(?m)^[ \t]*(?:(?:async|static)\s+)*%s\s*\(" % re.escape(name), code):
        close = match_close(code, m.end() - 1, "(", ")")
        brace = re.compile(r"\s*\{").match(code, close + 1)
        if brace:
            yield m.start(), match_close(code, brace.end() - 1, "{", "}")


def row_handler_hits(code, a, b):
    """Handler registrations in code[a:b] as (line, handler)."""
    for h in ROW_HANDLER.finditer(code, a, b):
        yield code[: h.start()].count("\n") + 1, h[1]


def c20_row_handlers():
    """No event handler is registered inside a row rendered by v_virtual_list / uniform_list / list, directly or in
    a method of the same file that the row renderer calls one level down (herdr-api.md pitfall: v_virtual_list rows)."""
    for path, src in mod_js():
        code = mask(src)
        for m in VLIST_CALL.finditer(code):
            open_ = m.end() - 1
            close = match_close(code, open_, "(", ")")
            seen = set()
            for line, handler in row_handler_hits(code, open_, close):
                seen.add(line)
                fail("C20", "pitfall: v_virtual_list rows", f"{path}:{line} registers {handler} in a virtual list row; Herdr throws there and the list draws nothing",
                     "use the list's on_item_click(key, cx) / on_item_secondary_click, hover styles and tooltips, not handlers on the row")
            for call in ROW_THIS_CALL.finditer(code, open_, close):
                for start, end in method_spans(code, call[1]):
                    for line, handler in row_handler_hits(code, start, end):
                        if line in seen:
                            continue
                        seen.add(line)
                        fail("C20", "pitfall: v_virtual_list rows",
                             f"{path}:{line} registers {handler} in this.{call[1]}(), which a virtual list row calls; Herdr throws and the list draws nothing",
                             "use the list's on_item_click(key, cx) / on_item_secondary_click, hover styles and tooltips, not handlers on the row")


INIT_EFFECT = re.compile(r"\b(?:cx\.timer\.every|watchFolder|exec|readTextFile|nextCommand)\s*\(")


def c21_checking_guard():
    """init() methods that start timers, watches, I/O, or command loops must guard with checking() (herdr-api.md)."""
    for path, src in mod_js():
        code = mask(src)
        for start, end in method_spans(code, "init"):
            body = code[start:end]
            m = INIT_EFFECT.search(body)
            if m and "checking(" not in body:
                line = code[: start + m.start()].count("\n") + 1
                fail("C21", "R1.13", f"{path}:{line} runs side-effect in init() without checking() guard",
                     "add `if (checking()) return;` before starting timers, watchers, or I/O in init()")


EXEC_GIT = re.compile(r"""exec\(\s*["']git["']\s*,\s*\[([^\]]*)\]""")
GIT_READONLY_LOCKED = {"status", "log", "diff", "show"}


def c22_git_no_optional_locks():
    """Direct exec('git', [...]) read-only subcommands (status/log/diff/show) must pass --no-optional-locks (engineering-guardrails.md)."""
    for path, src in mod_js():
        code = strip_comments(src)
        for m in EXEC_GIT.finditer(code):
            tokens = re.findall(r"""["']([^"']*)["']""", m[1])
            if "--no-optional-locks" in tokens:
                continue
            rest, after_c = [], False
            for tok in tokens:
                if after_c:
                    after_c = False
                    continue
                if tok in ("-c", "-C"):
                    after_c = True
                    continue
                if not tok.startswith("-"):
                    rest.append(tok)
            if rest and rest[0] in GIT_READONLY_LOCKED:
                line = code[: m.start()].count("\n") + 1
                fail("C22", "R10.5", f"{path}:{line} runs `git {rest[0]}` via exec() without --no-optional-locks",
                     "pass '--no-optional-locks' (or use a git() wrapper that includes it)")


LOCAL_PATH_RE = re.compile(r"(?:[A-Z]:\\(?:Users|Repos)\\|/c/Users/|/Users/[a-zA-Z0-9_-]+/)")
LOCAL_PATH_EXEMPT = {"scripts/ui-check.py", "scripts/check-checks.py"}
PROJECT_TOOLS_RE = re.compile(r"""exec\(\s*["'](?:prettier|oxfmt|biome|eslint)["']""")


def tracked_files():
    listed = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout.decode("utf-8", "replace")
    return [rel for rel in listed.split("\0") if rel and os.path.isfile(P(rel))]


def c23_english_docs():
    """Tracked Markdown docs and design JSON files are written in English (no CJK characters)."""
    for rel in tracked_files():
        if not (rel.endswith(".md") or (rel.startswith("design/") and rel.endswith(".json"))):
            continue
        with open(P(rel), encoding="utf-8", errors="replace") as f:
            for i, line in enumerate(f, 1):
                if CJK.search(line):
                    fail("C23", "H3/U6", f"{rel}:{i} contains non-English CJK text", "write all tracked docs and design files in English")
                    break


def c24_no_local_paths():
    """Tracked non-binary files must not contain hardcoded local machine paths."""
    for rel in tracked_files():
        if rel in LOCAL_PATH_EXEMPT or rel.lower().endswith(BINARY_EXT + (".svg",)):
            continue
        with open(P(rel), encoding="utf-8", errors="replace") as f:
            for i, line in enumerate(f, 1):
                if LOCAL_PATH_RE.search(line):
                    fail("C24", "H2", f"{rel}:{i} contains a hardcoded local machine path", "remove machine-specific user/repo paths")
                    break


def c25_oxlint_hygiene():
    """No rule in .oxlintrc.json uses 'warn', and every top-level 'off' rule has an adjacent reason comment."""
    raw = open(P(".oxlintrc.json"), encoding="utf-8").read()
    lines = raw.splitlines()
    stripped = "\n".join(re.sub(r"^\s*//.*$", "", l) for l in lines)
    cfg = json.loads(stripped)
    def find_warns(obj, prefix=""):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if v == "warn" or (isinstance(v, list) and v and v[0] == "warn"):
                    fail("C25", "U22", f".oxlintrc.json {prefix}{k} is set to 'warn'", "use 'error' or 'off' with a reason comment")
                elif isinstance(v, (dict, list)):
                    find_warns(v, f"{prefix}{k}.")
        elif isinstance(obj, list):
            for item in obj:
                find_warns(item, prefix)
    find_warns(cfg)
    in_rules = False
    for idx, line in enumerate(lines):
        if re.match(r'^\s*"rules"\s*:\s*\{', line):
            in_rules = True
            continue
        if in_rules and re.match(r'^  \},?\s*$', line):
            in_rules = False
            continue
        if not in_rules:
            continue
        m = re.match(r'^\s*"([^"]+)"\s*:\s*"off"', line)
        if not m:
            continue
        prev_c = idx > 0 and lines[idx - 1].lstrip().startswith("//")
        next_c = idx + 1 < len(lines) and lines[idx + 1].lstrip().startswith("//")
        if not (prev_c or next_c):
            fail("C25", "U22", f".oxlintrc.json:{idx + 1} disables {m[1]!r} without an adjacent reason comment", "add a // comment explaining why the rule is off")


def c26_layout_and_manifests():
    """Layout awsome-* mod references exist in mods/ and mod.json place stays 'none' (except awsome-changes: 'right')."""
    layout = load("config", "layouts", "awsome.json")
    mods_dir = {d for d in os.listdir(P("mods")) if os.path.isdir(P("mods", d))}
    def walk(node):
        if isinstance(node, dict):
            mod = node.get("mod")
            if isinstance(mod, str) and mod.startswith("awsome-") and mod not in mods_dir:
                fail("C26", "U11", f"config/layouts/awsome.json references missing mod {mod!r}", "ensure every layout awsome-* mod exists in mods/")
            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for item in node:
                walk(item)
    walk(layout)
    for mod in sorted(mods_dir):
        mf = P("mods", mod, "mod.json")
        if not os.path.isfile(mf):
            continue
        place = load("mods", mod, "mod.json").get("place", "none")
        allowed = "right" if mod == "awsome-changes" else "none"
        if place != allowed:
            fail("C26", "U10", f"mods/{mod}/mod.json has place={place!r} (expected {allowed!r})", "set place to 'none' so Herdr does not auto-dock duplicate panels")


def c27_no_project_tool_exec():
    """Mods must not invoke project formatters or linters via exec()."""
    for path, src in mod_js():
        code = strip_comments(src)
        for m in PROJECT_TOOLS_RE.finditer(code):
            line = code[: m.start()].count("\n") + 1
            fail("C27", "U2", f"{path}:{line} invokes a project formatter/linter via exec()", "mods consume external project state only; never run formatters/linters")


DIRECTIVE_COMMENT_RE = re.compile(r"^/(?:/|\*)\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?\b.*--\s+\S+")
REGEX_PREFIX_KW = {"return", "case", "throw", "in", "of", "typeof", "void", "delete", "new", "yield", "await", "else", "do"}
REGEX_PREFIX_PUNCT = set("([{,;:?!=&|^~+-*%<>")


def iter_js_comments(src):
    """Yield (line_no, raw_comment) for every // or /* */ comment in JS source."""
    n = len(src)
    i = 0
    last_tok_kind = "start"
    tmpl_stack = []
    while i < n:
        ch = src[i]
        if tmpl_stack and tmpl_stack[-1] == "tmpl":
            if ch == "\\":
                i += 2
            elif ch == "`":
                tmpl_stack.pop()
                last_tok_kind = "other"
                i += 1
            elif src.startswith("${", i):
                tmpl_stack.append("${")
                last_tok_kind = "punct"
                i += 2
            else:
                i += 1
            continue
        if ch.isspace():
            i += 1
            continue
        if src.startswith("//", i):
            j = src.find("\n", i)
            end = n if j < 0 else j
            yield src[:i].count("\n") + 1, src[i:end]
            i = end
            continue
        if src.startswith("/*", i):
            j = src.find("*/", i + 2)
            end = n if j < 0 else j + 2
            yield src[:i].count("\n") + 1, src[i:end]
            i = end
            continue
        if ch in ('"', "'"):
            i += 1
            while i < n:
                if src[i] == "\\":
                    i += 2
                elif src[i] == ch or src[i] == "\n":
                    i += 1
                    break
                else:
                    i += 1
            last_tok_kind = "other"
            continue
        if ch == "`":
            tmpl_stack.append("tmpl")
            i += 1
            continue
        if ch == "{" and tmpl_stack:
            tmpl_stack.append("{")
            last_tok_kind = "punct"
            i += 1
            continue
        if ch == "}" and tmpl_stack:
            top = tmpl_stack.pop()
            if top != "${":
                last_tok_kind = "punct"
            i += 1
            continue
        if ch == "/" and last_tok_kind in ("start", "punct", "kw"):
            j = i + 1
            in_class = False
            while j < n:
                rc = src[j]
                if rc == "\\":
                    j += 2
                elif rc == "[":
                    in_class = True
                    j += 1
                elif rc == "]":
                    in_class = False
                    j += 1
                elif rc == "/" and not in_class:
                    j += 1
                    while j < n and src[j].isalpha():
                        j += 1
                    break
                elif rc == "\n":
                    break
                else:
                    j += 1
            i = j
            last_tok_kind = "other"
            continue
        if ch.isalpha() or ch in ("_", "$"):
            j = i + 1
            while j < n and (src[j].isalnum() or src[j] in ("_", "$")):
                j += 1
            last_tok_kind = "kw" if src[i:j] in REGEX_PREFIX_KW else "other"
            i = j
            continue
        if ch.isdigit():
            j = i + 1
            while j < n and (src[j].isalnum() or src[j] in (".", "_")):
                j += 1
            last_tok_kind = "other"
            i = j
            continue
        if src.startswith("=>", i):
            last_tok_kind = "punct"
            i += 2
            continue
        if src.startswith("++", i) or src.startswith("--", i):
            last_tok_kind = "other"
            i += 2
            continue
        last_tok_kind = "punct" if ch in REGEX_PREFIX_PUNCT else "other"
        i += 1


def test_mjs():
    out = []
    for r, _, files in os.walk(P("tests")):
        for f in sorted(files):
            if f.endswith(".mjs"):
                full = os.path.join(r, f)
                out.append((os.path.relpath(full, ROOT).replace(chr(92), "/"), open(full, encoding="utf-8").read()))
    return out


def c28_no_comments():
    """Keep mods/**/*.js and tests/**/*.mjs free of non-directive comments (convert rules to checks or docs)."""
    for path, src in list(mod_js()) + test_mjs():
        for line, comment in iter_js_comments(src):
            if not DIRECTIVE_COMMENT_RE.match(comment.strip()):
                fail("C28", "U23", f"{path}:{line} contains a non-directive comment ({comment.strip()[:50]!r})",
                     "remove the comment; make the code self-documenting or promote the rule to docs/checks")
                break


def c29_no_overlay_close_in_teardown():
    """View.close() is Herdr's teardown hook and must not call closeOverlay(); use dismiss()."""
    for path, src in mod_js():
        code = mask(src)
        for start, end in method_spans(code, "close"):
            body = code[start:end]
            m = re.search(r"\bcloseOverlay\s*\(", body)
            if m:
                line = code[: start + m.start()].count("\n") + 1
                fail("C29", "R1.14", f"{path}:{line} calls closeOverlay() inside close() teardown hook",
                     "move closeOverlay() to dismiss(); close() is for watcher/timer cleanup only")


WIDGET_NEW_RE = re.compile(r"\b(?:InputState|TextareaState|ScrollHandle|VirtualListScrollHandle|EditorState)\.new\s*\(")


def c30_no_render_widget_creation():
    """Never allocate stateful GPUI widget handles/states inside render()."""
    for path, src in mod_js():
        code = mask(src)
        for start, end in method_spans(code, "render"):
            body = code[start:end]
            m = WIDGET_NEW_RE.search(body)
            if m:
                line = code[: start + m.start()].count("\n") + 1
                fail("C30", "R1.15", f"{path}:{line} creates stateful widget ({m[0].rstrip('(')}) inside render()",
                     "create InputState/ScrollHandle/EditorState once in init() or an action handler, never in render()")


ECHO_TOOLTIP_RE = re.compile(r'\.tooltip\(\s*"([^"\\]+)"\s*\)[^;{}]*?\.child\(\s*"\1"\s*\)', re.DOTALL)


def c33_echo_tooltips():
    """Never set a static tooltip that duplicates the element's own visible static label (L20)."""
    for path, src in mod_js():
        code = strip_comments(src)
        for m in ECHO_TOOLTIP_RE.finditer(code):
            line = code[: m.start()].count("\n") + 1
            fail("C33", "L20", f"{path}:{line} repeats visible label {m[1]!r} in .tooltip()",
                 "remove the echo tooltip or explain state/target/shortcut instead")


NULLABLE_CHILD_RE = re.compile(r"\.child\(\s*HScrollbar\(")


def c34_nullable_child():
    """Never pass nullable HScrollbar(...) directly into .child(); guard with .when(Boolean(hscroll), ...)."""
    for path, src in mod_js():
        code = strip_comments(src)
        for m in NULLABLE_CHILD_RE.finditer(code):
            line = code[: m.start()].count("\n") + 1
            fail("C34", "R1.15", f"{path}:{line} passes HScrollbar() directly to .child() without a null guard",
                 "assign const hscroll = HScrollbar(...) and attach with .when(Boolean(hscroll), (el) => el.child(hscroll))")


CHECKS = [c1_sources, c2_contrast, c3_layout, c4_no_new_hex, c5_shared, c6_english, c7_menus, c8_icons, c9_tokens, c10_way_back, c11_flows, c12_conventions, c13_defaults, c14_restraint, c15_git_status, c16_git_writes, c17_async_timer, c18_one_writer, c19_line_endings, c20_row_handlers, c21_checking_guard, c22_git_no_optional_locks, c23_english_docs, c24_no_local_paths, c25_oxlint_hygiene, c26_layout_and_manifests, c27_no_project_tool_exec, c28_no_comments, c29_no_overlay_close_in_teardown, c30_no_render_widget_creation, c33_echo_tooltips, c34_nullable_child]


def main():
    args = sys.argv[1:]
    if "--baseline" in args:
        with open(BASELINE, "w", encoding="utf-8", newline="\n") as f:
            json.dump(hex_counts(), f, indent=2, sort_keys=True); f.write("\n")
        print(f"baseline written: {BASELINE}")
        return 0
    if "--text-baseline" in args:
        with open(TEXT_BASELINE, "w", encoding="utf-8", newline="\n") as f:
            json.dump(long_texts(), f, indent=2, sort_keys=True, ensure_ascii=False); f.write("\n")
        print(f"text baseline written: {TEXT_BASELINE}")
        return 0
    if "--hook" in args:
        try:
            event = json.loads(sys.stdin.buffer.read().decode("utf-8"))
        except Exception:
            return 0
        path = (event.get("tool_input") or {}).get("file_path") or ""
        try:
            rel = os.path.relpath(os.path.abspath(path), ROOT).replace(chr(92), "/") if path else ""
        except ValueError:  # another drive on Windows: not part of this repo
            return 0
        if not re.match(r"^(mods|config|design|scripts)/", rel):
            return 0
    for check in CHECKS:
        try:
            check()
        except Exception as e:  # a broken check is a failure, never a silent pass
            fail(check.__name__.split("_")[0].upper(), "-", f"{check.__name__} crashed: {e!r}", "fix scripts/ui-check.py")
    if failures:
        out = sys.stderr
        print(f"ui-check: {len(failures)} problem(s). See .agents/rules/.", file=out)
        for f in failures:
            print("  " + f, file=out)
        return 2 if "--hook" in args else 1
    if "--hook" not in args:
        print(f"ui-check: all {len(CHECKS)} checks pass")
    return 0


if __name__ == "__main__":
    sys.exit(main())
