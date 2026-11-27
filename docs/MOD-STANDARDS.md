# Herdr mod 规范

这是 Herdr mod 编写的官方规则和最佳实践清单，每条都附出处。规则来自 `defaults/AGENTS.md` 和官方 mod，它们位于 Herdr app 仓库 `herdr-app`（官方仓库 https://github.com/herdrdev/herdr-app ，克隆到本仓库旁边，只读）中，提取自提交 `1180a5c`。用它检查本仓库里的每个 mod，以及每个新 mod 或重构是否符合规则。拿不准时，去读引用的出处（`herdr-app`），不要凭猜测。

出处的写法：`AGENTS.md:<行号>` 指 `herdr-app\defaults\AGENTS.md`，其后附一段逐字引文，引文在该行或下一行。`defaults/mods/<mod>/<file>:<行号>` 指官方 mod。惯例（pattern）指观察到的习惯，不是写明的规则。`herdr.d.ts` 和 `src/mods.rs` 的引用方式相同。

## 1 生命周期与模块作用域

- R1.1 视图是 `main.js`，它的默认导出是继承 `View` 的类；`init(props, cx)` 每个副本运行一次，`render(cx)` 在每次重绘后再次运行。出处：AGENTS.md:1063 "default-exports a class extending `View`"。检查：`grep -n "export default class .* extends View" <mod>/main.js`。
- R1.2 模块代码每个源码版本只运行一次，并被所有副本共享，所以实例状态和宿主调用放在 `constructor`/`init` 里，不要放在模块顶层。出处：AGENTS.md:1067 "Module code runs once per source version and is shared by copies"。检查：人工：模块顶层（类之外）没有 `exec(`、`watchFolder(`、`localStorage` 或可变状态。
- R1.3 不要在模块顶层对 `globalThis` 产生副作用。出处：AGENTS.md:947 "on `globalThis` out of the module's top level"。检查：`grep -n "globalThis" <mod>/*.js`。
- R1.4 不要使用顶层 `await`；异步工作在 `init` 里用 `cx.spawn` 启动。出处：AGENTS.md:1074 "no top-level `await` (use"。检查：`grep -nE "^await |^const .*= await" <mod>/*.js`。
- R1.5 每个副本有自己的实例和自己的任务。出处：AGENTS.md:1069 "Each copy gets its own instance and tasks."。检查：人工：没有共享的可变模块变量保存副本级状态。
- R1.6 永远不要保存 `cx` 以后再用；每个回调都使用自己的 `cx`。出处：AGENTS.md:1071 "Never keep a `cx` and use it later."。检查：人工：没有把 `cx` 存到 `this` 上，也没有从之前的回调里捕获 `cx`。
- R1.7 `cx` 属于启动该任务的副本，所以 `cx.notify()` 只重绘那个副本。出处：AGENTS.md:1300 "A task's `cx` belongs to the copy that started it"。检查：人工。
- R1.8 导出的 `View` 上可选的 `async close(cx)` 会在其窗格、标签页、槽位或浮层关闭时，以及应用退出时，被调用一次最终；隐藏的副本或非激活的标签页不会调用它。出处：AGENTS.md:1080 "an optional `async close(cx)` on the exported `View`"。检查：`grep -n "close(cx)" <mod>/main.js`。
- R1.9 `close()` 中的清理最多只有 250 毫秒，所以在这里启动清理，不要等待之前启动的工作，也不要开始长期运行的工作。出处：AGENTS.md:1085 "cleanup has at most 250 ms"。检查：人工。
- R1.10 副本第一次显示时启动，只要其块还在布局中就保持存活，无论是否显示。出处：AGENTS.md:948 "A copy starts the first time it shows"。检查：人工。
- R1.11 保存文件会原地重新加载每个副本；旧版本的任务和定时器会停止。出处：AGENTS.md:944 "The old build's tasks and timers stop"。检查：人工。
- R1.12 mod 是受信任的代码：命令和网络访问（包括 `fetch`）都不受限制。出处：AGENTS.md:1281 "Mods are trusted code"。检查：人工（安装别人的 mod 之前，见 R12.3）。
- R1.13 `init()` 在 `herdr-app check` 时会真的运行；启动辅助功能或写文件之前，用 `checking()` 守住。出处：AGENTS.md:1021 "use `if (checking()) return;` before starting helpers or writing files"。检查：`grep -n "checking()" <mod>/*.js`（官方 mod 都没有用它，见下方观察）。

## 2 渲染与实时数据

- R2.1 `cx.notify()` 之后，以及 Herdr 的实时数据变化时（空间、agent、终端、焦点、主题、共享状态），`render` 会再次运行。出处：AGENTS.md:1064 "whenever Herdr's live data changes (spaces, agents, terminals, focus,"。检查：人工。
- R2.2 不要轮询实时数据；Herdr 数据变化时本身就会重绘。出处：AGENTS.md:1066 "Don't poll those."。检查：人工：没有只为读取 `spaces()`、`agents()`、`terminals()` 或 `focused()` 而设的 `cx.timer`。
- R2.3 异步工作结束后调用 `cx.notify()`，让副本重绘。出处：惯例，`defaults/mods/spaces/main.js:173` 和 `defaults/mods/files/main.js:207`。检查：`grep -n "cx.spawn" <mod>/*.js`，并确认每个 spawn 都以 `cx.notify()` 结束。
- R2.4 实时数据通过函数读取：`spaces()`、`agents()`、`terminals()`、`panes()`、`focused()`、`layout()`、`theme()`。出处：AGENTS.md:1197 "Live data: `spaces()`"。检查：`grep -noE "\b(spaces|agents|terminals|panes|focused|layout)\(\)" <mod>/*.js`。
- R2.5 任何慢的操作都走 `exec` 或 `fetch`，不要放在渲染路径里。出处：AGENTS.md:1075 "Anything slow goes through `exec` or `fetch`."。检查：人工：`render(` 里没有 `exec` 调用。
- R2.6 显示 agent 的 mod 在 render 时调用 `setAgentOrder(...)`，让 `agent.next` 和 `agent.prev` 使用它的顺序。出处：AGENTS.md:177 "`setAgentOrder(list.map(a => a.address))`"。检查：当 mod 列出 agent 时，`grep -n "setAgentOrder" <mod>/*.js`。观察：`defaults/mods/agents/main.js:249`。
- R2.7 用 `.id("root").on_size_change(...)` 读取根元素的尺寸；它以逻辑像素报告 `{width, height}`，并且不改变 `props()`。出处：AGENTS.md:1077 "on the root `div()`, `h_flex()` or `v_flex()`"。检查：`grep -n "on_size_change" <mod>/*.js`。观察：`defaults/mods/tabs/main.js:148`。
- R2.8 使用 `v_virtual_list` 或 `h_virtual_list` 的列表需要容器给出确定的高度；如果任何地方都没有 `h(n)`，只有 `flex_1()` 链的话什么都不画。出处：AGENTS.md:1133 "They need a definite height from their container"。检查：人工：运行 `herdr-app check`，然后看截图。
- R2.9 事件位置和 `on_size_change` 的尺寸是窗口像素；和滚动句柄的值混用之前，先除以 `settings().zoom`。出处：AGENTS.md:1130 "Event positions and `on_size_change` sizes are window px"。检查：人工。
- R2.10 滚动位置通过 `ScrollHandle` 或 `VirtualListScrollHandle` 的 `offset()`、`content_size()` 和 `viewport_size()` 读取；在第一帧之前它们都是 0。出处：AGENTS.md:1123 "a virtual list's `VirtualListScrollHandle`"。检查：`grep -n "ScrollHandle" <mod>/*.js`。
- R2.11 `setWindowTitle` 只放在标题变化的地方，不要每次 render 都调。出处：AGENTS.md:1272 "title changes, not on every render."。检查：`grep -n "setWindowTitle" <mod>/*.js`。

## 3 定时器与动画

- R3.1 使用 `cx.timer`；mod 里没有 `setTimeout` 和 `setInterval`。出处：AGENTS.md:1074 "No `setTimeout`/`setInterval` (use `cx.timer`)"。检查：`grep -nE "setTimeout|setInterval" <mod>/*.js` 必须没有输出。观察：所有官方 mod 中为 0 处命中。
- R3.2 定时器只用于数据（时钟、拉取），并且只应按所显示内容变化的频率运行。出处：AGENTS.md:1100 "Timers are for data (a clock, a fetch), and only as often"。检查：人工：列出每个 `cx.timer.every` 及其间隔，见观察。
- R3.3 用原生方式做动画，不要用定时器：文字用 `.frames([...], ms)`，旋转图标用 `svg(...).spin(ms)`，变化用 `.loop(prop, {...})` 和 `.transition(...)`。出处：AGENTS.md:1092 "Animate natively, never with a timer."。检查：`grep -nE "cx.timer.every\((3[0-9]|[4-9][0-9])\b" <mod>/*.js`（短间隔；唯一的官方例外见观察）。
- R3.4 每次重绘都会重绘整个窗口，所以只为动画而只调用 `cx.notify()` 的定时器会耗电。出处：AGENTS.md:1092 "Every redraw of a mod redraws"。检查：`grep -n "cx.timer.every(.*cx.notify" <mod>/*.js`。
- R3.5 窗口隐藏时定时器仍会运行，所以要温和轮询；要暂停的话，检查 `window()?.visible`，为 false 时停止。出处：AGENTS.md:1101 "Mod timers keep running while the window is"。检查：`grep -n "window()" <mod>/*.js`，在每个定时器回调里查看。
- R3.6 `herdr-app check` 时 `window()` 为 null；用 `?.` 读取它。出处：AGENTS.md:1104 "`window()` is null when there is no window"。检查：`grep -n "window()\." <mod>/*.js`（必须是 `window()?.`）。
- R3.7 一次性动作用 `cx.timer.after(ms, ...)`，例如 render 后让输入框获得焦点。出处：惯例，`defaults/mods/prompt/main.js:17` 和 `defaults/mods/help/main.js:30`。检查：`grep -n "timer.after" <mod>/*.js`。
- R3.8 Herdr 自己的窗口检查是 `window()?.visible`（AGENTS 和 herdr.d.ts）；几个官方 mod 改用 `window()?.active`。出处：herdr.d.ts line 308 "read it as `window()?.visible`"，以及惯例 `defaults/mods/files/main.js:94`。检查：`grep -n "window()?.active" <mod>/*.js`；决定 mod 指的是哪个字段，并注明两者的区别。

## 4 文件与监听

- R4.1 `watchFolder(dir)` 只适用于本地；远程空间的文件夹，改用定时器轮询。出处：AGENTS.md:1256 "(here only; poll a remote space's folder)"。检查：`grep -n "watchFolder" <mod>/*.js`，并确认每一处都是本地文件夹。
- R4.2 `watchFolder` 在 `dir` 下有内容变化时，以变化的路径解析；它是一次性的，所以要在循环里再次 await。出处：AGENTS.md:1267 "for (;;) { await watchFolder(dir); this.reload(); cx.notify(); }"。检查：人工：循环在每次结果后再次调用 `watchFolder`。观察：`defaults/mods/files/main.js:109-113`、`defaults/mods/spaces/main.js:283-296`。
- R4.3 当文件夹不再显示时，保留 promise 并调用 `.cancel()`；取消时以 `[]` resolve。出处：AGENTS.md:1263 "The returned promise also has `cancel()`"。检查：`grep -n "cancel()" <mod>/*.js`。观察：`defaults/mods/files/main.js:106`。
- R4.4 同一时间最多 64 个文件夹可以有待处理的监听，空闲的监听可能被回收，所以开始监听时要重新加载。出处：AGENTS.md:1261 "At most 64 folders can have pending watches at once"。检查：人工。
- R4.5 在 Linux 上，Git 忽略的目录会被跳过，而超过 4096 个未忽略目录的树会拒绝监听；此时使用定时器兜底。出处：AGENTS.md:1258 "trees above 4096 non-ignored directories reject the watch; use a timer fallback."。检查：人工（在 Linux 上）。
- R4.6 关闭副本会取消它的待处理调用。出处：AGENTS.md:1266 "Closing a mod copy cancels its pending calls."。检查：人工。
- R4.7 Herdr 自己的 Files 和 Changes 会合并监听事件，并在窗口获得焦点时轮询，从 10 秒开始。出处：AGENTS.md:1268 "coalesce watch events and poll while the window is focused."。检查：仅供参考；重复轮询的 mod 不应再做一遍。
- R4.8 图片和 SVG 从 `~/.config/herdr-app` 引用：`image("mods/<name>/logo.svg")` 给出全彩图，`svg("mods/<name>/icon.svg")` 会用文字颜色着色。出处：AGENTS.md:956 "tinted with the text color"。检查：`grep -nE "image\(|svg\(" <mod>/*.js`。
- R4.9 在 `mods/` 下保存一个资源，会更新所有显示它的 mod。出处：AGENTS.md:956 "Saving an asset under `mods/` updates every"。检查：仅供参考。

## 5 命令、按键与焦点

- R5.1 所有改动都通过命令完成：`run(name, args)`；按键、菜单和 mod 使用同一份列表。出处：AGENTS.md:590 "The one way to change anything"。检查：`grep -n "run(" <mod>/*.js`。
- R5.2 传入所有必需参数；命令从不弹出对话框来询问。出处：AGENTS.md:732 "**You never get a dialog**"。检查：人工：每个 `run(...)` 调用都带上必需参数（见 `herdr-app commands`）。
- R5.3 未知的参数名是错误；绝不会回退到当前目标。出处：AGENTS.md:592 "Unknown argument names are errors and list"。检查：人工。
- R5.4 目标 ID（`id`、`pane`、`space`、`terminal`）必须是字符串。出处：AGENTS.md:595 "Target IDs (`id`, `pane`, `space`, `terminal`) must be strings."。检查：人工。
- R5.5 在终端菜单中，作用于 `target.terminal` 或 `target.pane`，绝不作用于当前焦点终端。出处：AGENTS.md:310 "`target.terminal` or `target.pane` in actions"。检查：`grep -n "target" <mod>/*.js`。
- R5.6 本 mod 的命令（`<mod>.<command>`）只会到达显示中的副本，通过 `nextCommand()`。出处：AGENTS.md:953 "`<mod>.<command>` reaches shown copies only."。检查：`grep -n "nextCommand" <mod>/*.js`。观察：`defaults/mods/win98/taskbar.js:91`。
- R5.7 mod 命令的 palette 条目需要一个显示中的副本用 `nextCommand()` 监听。出处：AGENTS.md:934 "A mod command needs a shown copy listening"。检查：`grep -n "palette" <mod>/mod.json`。观察：官方 mod 都没有添加 palette 条目。
- R5.8 `mod.json` 中的 `"focusable": true` 让 `pane.go` 把键盘交给显示中的副本；然后该副本通过 `nextCommand()` 收到 `"focus"`。出处：AGENTS.md:925 "lets `pane.go` give a shown copy the keyboard."。检查：`grep -n "focusable" <mod>/mod.json`。观察：官方 mod 都没有使用它。
- R5.9 键盘焦点：在 `init` 里创建 `this.h = cx.focus_handle()`，附加 `.track_focus(this.h).on_key_down(...)`，然后 `this.h.focus()`。出处：AGENTS.md:1116 "Keyboard: `this.h = cx.focus_handle()`"。检查：`grep -n "focus_handle\|track_focus" <mod>/*.js`。观察：`defaults/mods/changes/main.js:302`。
- R5.10 文本框用 `focus()` 获得键盘，用 `blur()` 交还；之后 Herdr 把键盘交还给对话框或窗格。出处：AGENTS.md:1162 "Text states (`InputState`, `TextareaState`, `EditorState`) take the"。检查：`grep -n "\.focus()\|\.blur()" <mod>/*.js`。观察：`defaults/mods/prompt/main.js:14-15`。
- R5.11 普通的 ctrl+字母会传给程序，除非绑定了；没有用户要求时，不要绑定它们。出处：AGENTS.md:566 "Plain ctrl+letters go to the program unless bound."。检查：`grep -nE "\"ctrl-[a-z]\"" <mod>/keys.json`。
- R5.12 mod 的按键绑定放在 `keys.json` 的 `mod:<name>` 段下；更具体的段优先。出处：AGENTS.md:550 "Sections: `global`, `layout:<name>`"。检查：`grep -n "mod:" <mod>/keys.json`。
- R5.13 添加自带 `keys.json` 的 mod 时，合并进用户的文件；替换用户已在使用的按键之前，要先询问。出处：AGENTS.md:503 "ask before replacing a key they already use."。检查：人工。
- R5.14 终端菜单会整个替换菜单，不会合并条目。出处：AGENTS.md:304 "A personal terminal menu replaces the whole menu"。检查：人工。

## 6 共享状态与 mod 之间的通信

- R6.1 `shared(key)` 读取、`setShared(key, value)` 写入，所有 mod 都能看到这份状态；设置它会重绘所有 mod。出处：AGENTS.md:1277 "`shared(key)` / `setShared(key, value)` (every mod". 出处：src/mods.rs:488 "Sets a value every mod can read (persisted in shared.json); mods re-render."。检查：`grep -n "setShared\|shared(" <mod>/*.js`。
- R6.2 共享状态在后台原子保存，最新的改动生效。出处：AGENTS.md:93 "Shared state is saved atomically in the background, with the latest change winning."。检查：仅供参考。
- R6.3 如果 `shared.json` 无效，Herdr 会把它保留为 `shared.json.corrupt-<time>`，然后从空状态开始。出处：AGENTS.md:95 "`shared.json.corrupt-<time>` before starting empty."。检查：仅供参考。
- R6.4 共享键按 mod 或功能分命名空间（`space.colors`、`win98.run`、`workspace.panels`、`sidebar.width`）。出处：惯例，`defaults/mods/spaces/main.js:468`、`defaults/mods/win98/dialog.js:60`、`defaults/mods/tabs/main.js:132`。检查：`grep -noE "(shared|setShared)\(\"[^\"]+\"" <mod>/*.js`。
- R6.5 mod 不能在运行时读取或修改其他 mod 的代码。出处：AGENTS.md:40 "read or change other mods' code at run time"。检查：`grep -nE "from \"\.\./|from \"\.\./\.\./" <mod>/*.js`（不允许跨 mod 导入）。
- R6.6 `localStorage` 由具有相同 props 的 mod 视图共享，也由它的链接处理器（props 为 null）共享。出处：AGENTS.md:1069 "Views with the same mod" 检查：人工。
- R6.7 agent 导航顺序通过 `setAgentOrder` 发布，Herdr 会保留它，直到下一次调用或重启。出处：AGENTS.md:179 "keeps the last published order until the next call or app restart"。检查：见 R2.6。

## 7 浮层、弹出层与对话框

- R7.1 `openOverlay({ mod, props, kind, width, height, at, frame })` 返回一个 id，新副本从 `props().overlay` 读取它。出处：AGENTS.md:1223 "openOverlay({ mod, props, kind:"。检查：`grep -n "openOverlay" <mod>/*.js`。
- R7.2 浮层用 `closeOverlay(props().overlay)` 或 `closeOverlay(id)` 关闭自己。出处：AGENTS.md:1224 "closes itself with"。检查：`grep -n "closeOverlay" <mod>/*.js`。观察：`defaults/mods/menu/main.js:115`、`defaults/mods/confirm/main.js:31`。
- R7.3 Esc 关闭最上层的对话框或弹出层，mod 不需要做任何事。出处：AGENTS.md:1225 "Esc closes the top dialog or popup."。检查：人工。
- R7.4 `frame: "none"` 会去掉 Herdr 的边框、圆角和阴影，所以 mod 自己画。出处：AGENTS.md:1226 "drops Herdr's border, corners and shadow"。检查：`grep -n "frame" <mod>/*.js`。
- R7.5 窗口（`kind: "window"`）会一直保持打开直到被关闭，位于布局之上、对话框之下；mod 没有阻止的按下会拖动它。出处：AGENTS.md:1229 "stay open until closed"。检查：人工。
- R7.6 mod 在可拖动区域内的控件要阻止按下事件，这样不会拖动。出处：AGENTS.md:270 "A mod's own control inside opts out by stopping the press"。检查：`grep -n "stop_propagation" <mod>/*.js`。观察：`defaults/mods/toast/main.js:45`。
- R7.7 用 `notify({ title, body, level, icon, timeout })` 发出通知；布局中的 toast mod 负责绘制它。出处：AGENTS.md:1227 "`notify({ title, body, level, icon, timeout })` posts a notification"。检查：`grep -n "notify(" <mod>/*.js`。
- R7.8 `notify` 的 `action` 会在通知被点击时运行命令，格式为 `action: { name, args }`。出处：AGENTS.md:1276 "`notify({ ..., action: { name, args } })`: the toast runs the command when clicked."。检查：人工。
- R7.9 `placement()` 告诉浮动副本它所在的位置；只有副本浮动时它才不为 null。出处：AGENTS.md:1221 "`placement()` (null unless this copy floats)."。检查：`grep -n "placement()" <mod>/*.js`。
- R7.10 链接处理器从 `link.js` 导出 `handleLink(click)`，返回 `"handled"` 或 `"pass"`，并有 30 秒来回答。出处：AGENTS.md:1003 "to try the next matching mod."；AGENTS.md:1005 "A handler has 30 seconds to"。检查：`test -f <mod>/link.js && grep -n "handleLink" <mod>/link.js`。官方 mod 都没有 `link.js`。

## 8 主题与外观

- R8.1 使用 `theme()` 颜色，让 mod 跟随用户的主题；不要写死十六进制颜色。出处：AGENTS.md:1091 "Use `theme()` colors so the mod follows the user's theme."。检查：`grep -nE "#[0-9a-fA-F]{3,8}\b" <mod>/*.js`（应为空，或只有与主题无关的值）。
- R8.2 颜色是主题名（`border`、`accent`、`surface` 等）或 `#rrggbb[aa]`。出处：AGENTS.md:302 "Colors are theme names (`border`, `accent`, `surface`, ...)"。检查：人工。
- R8.3 在应当同时适用于浅色和深色的布局里，用主题颜色名如 `chrome` 和 `canvas`，不要用十六进制。出处：AGENTS.md:350 "name theme colors (`chrome`, `canvas`) rather than"。检查：人工。
- R8.4 `theme()` 的名字有：`background`、`canvas`、`chrome`、`surface`、`popover`、`raised`、`hover`、`selected`、`border`、`input`、`foreground`、`muted`、`dim`、`accent`、`solid`、`working`、`blocked`、`done`、`idle`、`unknown`、`ansi0..15`。出处：AGENTS.md:1203 "`theme()` (every color by"。检查：`grep -noE "t\.[a-z_0-9]+" <mod>/*.js`，并与此列表对照（herdr.d.ts 为准）。
- R8.5 mod 的文字大小自己定，单位是 px，并随缩放变化。出处：AGENTS.md:367 "their text sizes are their own"。检查：人工。
- R8.6 尺寸按缩放 1 时的设计来写；`settings().zoom` 缩放整个应用。出处：AGENTS.md:757 "Write sizes as designed at zoom 1."。检查：人工。
- R8.7 用 `settings().dark` 读取当前外观。出处：AGENTS.md:1209 "`settings()` (with `dark`: the"。检查：`grep -n "settings()" <mod>/*.js`。

## 9 设置与存储

- R9.1 `localStorage` 是内置的：按 mod 和 props 分开，并且在重启后为该用户保留。出处：AGENTS.md:1282 "`localStorage` (shared by mod and props)"。检查：`grep -n "localStorage" <mod>/*.js`。观察：`defaults/mods/agents/main.js:89`。
- R9.2 从 `localStorage` 读取 JSON 要包在 `try` 里，并带一个兜底值。出处：惯例，`defaults/mods/agents/main.js:89-91` 和 `defaults/mods/tabs/main.js:34`。检查：`grep -n "localStorage.getItem" <mod>/*.js`，并确认每一处都在 `try` 中。
- R9.3 mod 可以读取主目录里的文件，并且只用 `fs/promises` 写入 `~/.config/herdr-app` 下。出处：AGENTS.md:1283 "(read in home, write under `~/.config/herdr-app`)"。检查：`grep -n "fs/promises\|writeTextFile" <mod>/*.js`。
- R9.4 mod 的状态保存在 `~/.config/herdr-app`（`shared.json`、`data/`）下，由 Herdr 写入。出处：AGENTS.md:91 "`shared.json`, `data/`, `seen.json`"。检查：仅供参考。
- R9.5 用户的设置通过 `settings()` 读取；按用户的外观覆盖属于 `settings.json`，不属于 mod。出处：AGENTS.md:750 "What's about the user, never a look"。检查：人工。

## 10 性能

- R10.1 不要轮询 Herdr 已经报告的内容；按实时数据重绘（R2.2）。出处：AGENTS.md:1066 "Don't poll those."。检查：见 R2.2。
- R10.2 每个定时器的间隔，只要数据允许就尽量长。出处：AGENTS.md:1101 "as what they show changes"。检查：见观察中官方 mod 使用的间隔。
- R10.3 只重绘的 `cx.timer.every` 回调是一种开销（R3.4）。出处：AGENTS.md:1092 "Every redraw of a mod redraws"。检查：见 R3.4。
- R10.4 使用 `exec` 时带上 `cwd` 和 `timeout`；默认是 30,000 毫秒，上限是 600,000 毫秒。出处：AGENTS.md:1241 "`timeout` is milliseconds, defaults to 30,000 and is capped at 600,000"。检查：`grep -n "exec(" <mod>/*.js`。
- R10.5 在只读的状态扫描中，`git` 要带上 `--no-optional-locks` 和 `core.fsmonitor=false`。出处：惯例，`defaults/mods/files/main.js:27` 和 `defaults/mods/changes/main.js:26`。检查：`grep -n "\"status\"" <mod>/*.js`。
- R10.6 长列表用 `ScrollHandle` 或虚拟列表，不要渲染每一行。出处：AGENTS.md:1118 "`ScrollHandle` from `gpui-base` scrolls a plain"。检查：人工；用 `herdr-app check` 测量（一个官方 mod 用了 `v_virtual_list`：`defaults/mods/changes/main.js`）。

## 11 mod 的结构与大小

- R11.1 mod 文件夹包含 `main.js`（视图）、可选的 `link.js`、`mod.json`，以及更多模块和图标，通过 `./ui.js` 或 `mods/<name>/...` 引用。出处：AGENTS.md:919 "the mod's view, if it has one"。检查：`ls <mod>`。
- R11.2 `mod.json` 的 `place` 可以是 `"right"`、`"left"`、`"top"`、`"bottom"` 或 `"none"`；作为另一个布局的一部分发布的 mod 使用 `"none"`。出处：AGENTS.md:921 "where it first appears:"。检查：`grep -n "\"place\"" <mod>/mod.json`。
- R11.3 `place` 不是 `"none"` 的 mod，会在 Herdr 第一次看到它的文件夹时，被停靠进当前显示的布局一次。出处：AGENTS.md:940 "The first time Herdr sees a folder, it docks one copy per `mod.json`"。检查：人工：新 mod 出现后看 `layouts/`。
- R11.4 每次改动后运行 `herdr-app check <folder>`；没有通过检查，就不要宣布 mod 完成。出处：AGENTS.md:1018 "Run it after every change." 以及 AGENTS.md:61 "Never call a mod done without a passing check"。检查：`herdr-app check <mod folder>`。
- R11.5 查看 `herdr-app status`；它的 `errors` 列表会显示损坏的 mod 和文件。出处：AGENTS.md:945 "A broken save keeps the old version running and shows in"。检查：`herdr-app status`，然后读 `errors`。
- R11.6 一个 mod 只做一个想法。出处：AGENTS.md:1302 "One mod per idea."。检查：人工。
- R11.7 除非请求需要，不要动其他 mod。出处：AGENTS.md:1303 "Don't touch other mods unless the request"。检查：人工。
- R11.8 随 Herdr 发布的 mod 是只读的；要修改，先用 `mod.clone` 复制一份。出处：AGENTS.md:200 "**Herdr's own layouts and mods are read-only.**" 以及 AGENTS.md:972 "duplicate with `mod.clone` before editing"。检查：不能原地编辑随应用发布的 mod 名。
- R11.9 不要编辑 `AGENTS.md` 或 `.d.ts` 文件；应用会重写它们。出处：AGENTS.md:1302 "Don't edit `AGENTS.md` or the `.d.ts` files"。检查：人工。
- R11.10 示例 mod 及其结构在 `defaults/mods/` 里；外观和 API 在 `gpui-kit.d.ts` 和 `herdr.d.ts` 里。出处：AGENTS.md:958 "The defaults are mods too, read them as examples"。检查：人工。

## 12 指南再三强调的其它要求

- R12.1 mod 不能使用 HTML、CSS、web view、Node API 或 `setTimeout`。出处：AGENTS.md:39 "You can't: use HTML, CSS, a web view, Node APIs or `setTimeout`"。检查：`grep -nE "document\.|require\(|setTimeout|setInterval" <mod>/*.js` 必须没有输出；仓库的 lint（`scripts/lint.sh`，no-undef，声明了 Herdr 的全局变量）也会抓到它们。注意 `window` 是 Herdr 的全局变量（`window.paint_path`，`herdr.d.ts`/`gpui-kit.d.ts`），`process` 也有声明，所以单独出现它们都不算违规。
- R12.2 mod 只在自己的块内绘制；块外只能通过浮层。出处：AGENTS.md:40 "outside your block except through overlays"。检查：人工。
- R12.3 添加别人的 mod 之前，如果它会访问网络、运行程序（`exec`、`hc`）或读取自己文件夹之外的文件，要告诉用户。出处：AGENTS.md:491 "tell the person if a mod reaches the network"。检查：`grep -nE "fetch\(|exec\(|hc\(|readTextFile|fs/promises" <mod>/*.js`。
- R12.4 要在用户的真实环境里运行程序，用 `exec`，不要用 `process.run`。出处：AGENTS.md:1239 "(the user's real environment; use this,"。检查：`grep -n "process\.run" <mod>/*.js`（必须为空）。
- R12.5 当 `on` 是空间的 `machine` 时，`exec` 在那台机器上运行；省略则在本机运行。出处：AGENTS.md:1239 "`on: space.machine` runs there, omitted means local"。检查：`grep -n "on:" <mod>/*.js`。
- R12.6 `setBadge(text)` 只在 macOS 上设置 Dock 图标的角标；`null` 或 `""` 会清除。出处：AGENTS.md:1273 "`setBadge(text)` puts `text` on the app's Dock icon (macOS; other platforms"。检查：`grep -n "setBadge" <mod>/*.js`。
- R12.7 链接处理器（R7.10）和 `link.js` 只有在 `mod.json` 声明了 `link_handlers` 时才会使用。出处：AGENTS.md:976 "In `mod.json`, declare what the mod can open:"。检查：`grep -n "link_handlers" <mod>/mod.json`。
- R12.8 mod 随 `herdr.d.ts`、`gpui-kit.d.ts` 一起发布；它们是 API 的准绳。出处：AGENTS.md:49 "so **the type files here are the truth**"。检查：人工。

## 官方 mod 中的观察

官方 mod：`defaults/mods/` 下有 21 个文件夹（`agents`、`changes`、`confirm`、`files`、`help`、`machine-add`、`menu`、`new-menu`、`pane`、`peek`、`picker`、`prompt`、`spaces`、`tabs`、`terminals-bar`、`terminals-pane`、`toast`、`win98`、`workspace-chrome`、`workspace-status`、`worktree`）。每个都有 `main.js` 和 `mod.json`，画图标的 mod 自带 `.svg` 文件。只有 `win98` 把代码拆成更多模块（`kit.js`、`menu.js`、`mines.js`、`sol.js`、`taskbar.js`、`window.js`、`desktop.js`、`dialog.js`、`clippy.js`；连同 `main.js` 共 10 个 JS 文件）。没有官方 mod 使用 `link.js`、`keys.json`、`palette` 或 `focusable`。

`main.js` 的行数（`wc -l`），取指南提到的 mod：`spaces` 573，`files` 285，`changes` 331，`tabs` 157，`menu` 161，`confirm` 53，`toast` 49，`workspace-status` 31。最大的 mod 是 `spaces`，573 行。其它 mod：`machine-add` 368，`worktree` 402，`agents` 474，`picker` 285，`terminals-bar` 188，`help` 91，`pane` 93，`peek` 102，`prompt` 50，`new-menu` 74，`workspace-chrome` 55，`terminals-pane` 62，`win98/main.js` 37。

官方 mod 中全部的 `cx.timer.every`（每一处）：

| 位置 | 间隔 | 用途 |
|---|---|---|
| `defaults/mods/agents/main.js:95` | 30000 ms | 调用 `cx.notify()`，让 “changed N min ago” 标签更新；不读取新数据 |
| `defaults/mods/changes/main.js:104` | 500 ms | `refreshIfDue` 检查 Git 状态是否到期（监听事件、轮询时间，或窗口重新获得焦点） |
| `defaults/mods/files/main.js:90` | 500 ms | `refreshIfDue`，与 Changes 相同的门控 |
| `defaults/mods/machine-add/main.js:83` | 3000 ms | 只在有机器待处理或刚添加了机器时，才重新读取机器列表 |
| `defaults/mods/spaces/main.js:106` | 15000 ms | `refreshMachines`：重新读取机器状态 |
| `defaults/mods/spaces/main.js:108` | 250 ms | `checkNew`：只为引用可能已变化的仓库刷新 Git 状态（`due`） |
| `defaults/mods/win98/dialog.js:74` | 1000 ms | 日期时间对话框里的时钟：每秒调用一次 `cx.notify()` |
| `defaults/mods/win98/mines.js:64` | 1000 ms | 扫雷游戏的已用秒数计时（由 `this.timer.cancel()` 停止） |
| `defaults/mods/win98/sol.js:42` | 1000 ms | 纸牌游戏的时钟和按时间扣分 |
| `defaults/mods/win98/sol.js:113` | 33 ms | 胜利动画，每个 tick 一帧，在 `launched === 52` 时结束。这是官方唯一用短定时器做动画的地方，与 R3.3 相矛盾 |
| `defaults/mods/win98/taskbar.js:79` | 60000 ms | 时钟滴答，用 `cx.timer.after` 在下一整分钟时启动 |

`cx.timer.after`（一次性）用于 `help`、`machine-add`、`picker`、`prompt`、`worktree`（render 后让输入框获得焦点）、`win98/dialog.js`（开机和欢迎序列），以及 `win98/taskbar.js:77`（对齐时钟）。

其它观察到的习惯：`window()?.active !== false` 用来控制 Git 轮询（`files/main.js:94`、`changes/main.js:108`）；AGENTS.md 为定时器记录的字段是 `visible`（R3.5、R3.8）。`setShared`/`shared` 使用带命名空间的键（R6.4）。`localStorage` 的读取都包在 `try` 中（R9.2）。`stop_propagation()` 用于可点击行内的控件（`toast/main.js:45`、`spaces/main.js:426`）。没有官方 mod 调用 `checking()`（R1.13）、`setTimeout` 或 `setInterval`（R3.1 成立）。

21 个 mod 中 API 的使用次数（使用每个 API 的文件数）：`theme()` 19，`exec(` 10，`notify(` 21（调用和 toast 中的副本），`run(` 22，`props()` 19，`spaces()` 15，`agents()` 7，`terminals()` 6，`layout()` 8，`openOverlay` 11，`closeOverlay` 16，`cx.spawn` 10，`cx.notify` 21，`hc(` 4，`placement()` 1，`checking()` 0，`fetch(` 0。

## 规则数量

规则共 108 条（第 1 到 12 节）。每条规则编号是 `R<节号>.<序号>`。
