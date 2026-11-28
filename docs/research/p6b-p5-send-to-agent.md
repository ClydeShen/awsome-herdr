# P6b / P5 调研：把选区和评论发给 agent

调研日期 2026-11-28，只读调研，没有改代码。目的：给 P6b（awsome-viewer 与 agent 打通）和 P5（awsome-changes 的 review）做设计讨论的材料。约束（用户）：所有 agent CLI 都能用（Claude Code、Codex、OpenCode、Cursor、Copilot、Gemini……），只用 Herdr 自己的机制，不为某一个 agent 写特殊处理。

文中 `herdr-app/...` 指官方仓库 herdr-app；`gpui-kit.d.ts` 是安装后生成的类型文件，不在仓库里。克隆的第三方仓库都只读过，没有运行。

## 结论先行

1. **发送通道用 `hc send`（经 `hc([...])`），不再用现在的"剪贴板 + `terminal.paste`"。** `hc send <terminal> <text>` 是 Herdr 自带的"粘贴文本再按 Enter"，会等用户没写完的草稿，有 `--if idle`、`--force`、`--json`；不碰用户剪贴板，也不用抢焦点。agent 无关，因为它只往终端里粘文本。来源：`hc send --help`；`herdr-app/defaults/AGENTS.md:1293`。
2. **要不要按 Enter 做成"发送"和"只放进输入框"两种。** `hc send` 总是带 Enter；"只粘贴不发送"目前只有 `terminal.paste`（粘剪贴板、焦点在目标 pane）这条路。建议默认 `hc send`（review 一轮发出去），"放进输入框再改"作为次级动作。见"待决定"Q2。
3. **一套评论模型，字段取 GitHub PR review 评论**（`path`、`line`、`side`、`start_line`、`body`），多出 `code`（评论时的代码快照）和 `source`（仓库）。P5 和 P6b 共用同一份数据和同一个 formatter。已有三个 Herdr review mod 都是这么做的，字段几乎一致（见 §2）。来源：GitHub REST 文档；`herdr-code-review/.../comment-model.js`。
4. **发给 agent 的格式用纯 Markdown：** 开头一句说明 + 每条评论一个 `### path:lines` 标题 + 围栏代码引用 + `Comment:`。这是 Plannotator、herdr-reviewer、herdr-code-review 三家都在用的形态，任何 agent 都读得懂。行号写成 `path:12-18`（和终端里 Herdr 能识别、Claude Code 的 `@file#5-10` 都对得上），围栏长度要比代码里最长的反引号串多一个（Plannotator 的做法）。
5. **终端里 `path:line` 点击跳进编辑器：用 Herdr 的 `link_handlers` + `link.js`。** Herdr 已经检测路径和 `:line:column`、`:5-12`、`#L5` 范围，直接给 mod 一个 `{path, line, column}`；不需要自己解析终端文字。限制：Windows 反斜杠路径和纯文件名不会被送来。来源：`herdr-app/defaults/AGENTS.md:974` 起，`herdr-app/defaults/herdr.d.ts:462`。
6. **"agent 打开文件"不需要新机制：** 零配置的做法是 agent 在输出里写 `path:line`，用户 Ctrl+点击（结论 5）；agent 能执行 shell 时，可以 `herdr-app do tab.new --mod awsome-viewer --props '{...}'`（`tab.new` 有 `mod` 和 `props` 参数）。不要做 MCP 服务器或 per-agent 钩子。
7. **不要照抄 Plannotator 的回传方式。** 它回传靠每个 agent 一套插件（Claude Code 的钩子、Codex 的 `Stop` 钩子、OpenCode 插件、Gemini 钩子……），这正是用户要避开的；能借的只是它的评论模型和 Markdown 导出格式。
8. **要面对的风险：** agent 正在工作中粘贴、长文本被某些 CLI 截断或折叠、Windows 上多行粘贴。对策放在 §5：发送前看 `agents()` 的 `status`，忙时默认不发（或确认），超过约 8 KB 提示，很长时改成"写一个文件，只发路径"。

## 1. Herdr 自己的能力

### 1.1 往 agent 终端送文本

| 机制 | 行为 | 来源 |
|---|---|---|
| `hc([...])`（mod 里的函数） | 运行 herdr-core 的 `hc`，加 `--json` 得到机器可读输出 | `herdr-app/defaults/herdr.d.ts:17` |
| `hc send <t> <text>` | "Paste text into a terminal and press Enter (waits for a person's unfinished draft)"。选项：`--force`（程序 blocked 时也输入，可能回答它的对话框）、`--if idle|working`、`--wait`、`--json` | `hc send --help` |
| 草稿保护 | send 会等用户没写完的草稿，最多 60 秒（`draft_wait` 可配）。`hc` 对 blocked 的终端默认拒绝 | `hc --skill`（"Sends and parent notes wait for an unfinished draft"） |
| 启动中的 agent | "a send to a booting agent can be dropped"；先等就绪再发 | `hc --skill` |
| `hc keys <t> enter\|esc\|ctrl+c…` | 按键，不是粘贴 | `hc keys --help` |
| `hc put <t> <file>` | 把本地文件放到终端旁边（所在机器），打印落点路径；远程 space 用 | `hc put --help` |
| `hc read <t> [--lines N]` | 读终端屏幕和历史，用来确认发出去了 | `hc read --help` |
| `terminal.paste`（命令） | 粘贴系统剪贴板到**当前聚焦**的终端；文件当作拖入 | `herdr-app/defaults/AGENTS.md:662` |
| `terminal.select` / `adjust_selection` / `selection` | 终端的选区可以设置和读取（`terminals()`、`focused()` 的 `selection`，行列从 0 起，端点含两端） | `herdr-app/defaults/AGENTS.md:676-686` |
| `agents()` | 每个 agent 有 `address`、`space`、`tab`、`status`（idle / working / blocked / done）、`app`（如 `claude-code`、`codex`）、`focused` | `herdr-app/defaults/herdr.d.ts`（`AgentInfo`） |

没有 `terminal.send_text` 之类的 app 命令：mod 要往终端送字，只有 `hc send`（带 Enter）和"剪贴板 + `terminal.paste`"（不带 Enter）两条路。`hc` 的"粘贴"是不是 bracketed paste，官方文档没写；Juhas 的验收记录里用一个开了 bracketed paste 的 raw 终端验证过"有粘贴包裹、结尾有 Enter"，**这是第三方在测试终端里的结果，没有在真实 agent 上验证**。来源：Juhas 的 `docs/acceptance.md`。

本仓库现状：文件树的 `sendToAgent()` 写 `@path ` 到剪贴板，聚焦 agent 的 pane，调 `terminal.paste`，600 ms 后还原剪贴板（`mods/awsome-filetree/main.js:172-190`）。适合"把引用放进输入框，让用户接着打字"，不适合"一次发一整轮 review"（会占用户的剪贴板和焦点、文本多时慢）。

### 1.2 终端里的文件链接

- Ctrl 点击（macOS Cmd）终端里的链接，由 mod 处理。在 `mod.json` 里声明 `"link_handlers": [{"kind":"file","pattern":"(?i)\\.(ts|md)$"}]`，导出 `handleLink(click)`（`link.js`，可 async），返回 `"handled"` 或 `"pass"`。来源：`herdr-app/defaults/AGENTS.md:974-1000`。
- `click.link` 是 `{kind:"file", raw, path|null, line?, column?}`；`click.source` 是 `{terminal, machine, cwd, pane, tab, space}`。`:line`、`:line:column`、行范围 `:5-12`、`#L5-L12`、`#L5` 都被识别，`line` 取范围的第一行。`path` 在远程、解析不了或非 UTF-8 时为 null。来源：同上；`herdr-app/defaults/herdr.d.ts:462-483`。
- 限制：**"Bare filenames and backslash paths are skipped"**（纯文件名和反斜杠路径不会交给 mod）。Windows 上 agent 写 `src\a.ts:12` 就点不了；写 `src/a.ts:12` 可以。
- 第一次在个人布局上看到有 `link_handlers` 的 mod 时，Herdr 会把它加进布局（CLAUDE.md 里也记着类似的坑）。"A link handler starts without opening a view"：处理函数里没有界面，要交给 viewer 只能走共享状态或 `tab.new`，和现有的 `awsome-viewer.requests` 通道一致（`docs/REQUIREMENTS.md` §4.4 的搜索结果打开也这么做）。
- 调研的四个 review mod 和 Plannotator 都没有用 `link_handlers`；这一块没有现成实现可抄，只有官方文档。

### 1.3 agent 能不能让 Herdr 打开文件

- agent 在自己的 shell 里可以运行 `herdr-app do <command>`，例如 `herdr-app do tab.new --name ... --argv '["claude"]' --task "..."`，成功时返回 JSON。来源：`herdr-app/defaults/AGENTS.md:730-745`（"From a shell"）。
- `tab.new` 的参数里有 `mod` 和 `props`："or with a mod as its only pane (`mod`, its `props`: a file, a board)"。所以 `herdr-app do tab.new --mod awsome-viewer --props '{"file":"...","line":12}'` 能开一个 viewer 标签。来源：`herdr-app commands` 输出；`herdr-app/defaults/AGENTS.md:609-613`。
- 给一个已打开的 mod 发命令：`<mod>.<command>` 无参数，要有显示中的副本在 `nextCommand()` 里听（`herdr-app/defaults/AGENTS.md:932-936`），带不了路径。所以"让预览列打开某文件"没有带参数的官方入口，只能 `tab.new` 开新标签，或者让 agent 写请求文件再由 mod `watchFolder` 读（只能写 `~/.config/herdr-app`，且是自造机制，不建议）。
- 前提：agent 的 shell 里要找得到 `herdr-app`。官方会装 `~/.local/bin/herdr-app` 链接（`AGENTS.md` 末尾），Windows 未验证。

### 1.4 Editor 里的选区

- `EditorState.selected_range(): InputRange`，UTF-16 偏移，光标时 `start == end`；还有 `set_selected_range`、`replace`、`value()`、`focus()`。来源：`gpui-kit.d.ts`（`EditorState`，约 21555-21580 行）。
- 事件只有 `on("change" | "submit" | "focus" | "blur" | "paste_other")`，**没有"选区变化"事件**。选区只能在渲染或用户动作（快捷键、右键菜单）里读：把 `value()` 前 `start` 个字符数换行符，得到行号。viewer 已经用 `selected_range` 做保存、跳行、注释（`docs/REQUIREMENTS.md` §4.8 "补上的功能"）。
- Markdown 渲染视图是 `TextView`，有 `on_selection_change(handler)`，给出 `TextViewSelection`（含指回 Markdown 源码的 UTF-16 `range`，不一定有）。来源：`gpui-kit.d.ts`（`TextViewSelection`，约 20757-20779 行）。
- 终端选区（agent 输出里选的字）也能读：`focused().selection`，但只有行列，要用 `hc read` 取文字。

## 2. 已有的 Herdr mod

herdr.dev/mods 页面共 300+ 项，多数只有名字、作者、星数，没有描述；与本题相关的几个我读了代码。

| mod | 做什么 | 怎么发给 agent | 评论数据 |
|---|---|---|---|
| **herdr-reviewer**（vytasgavelis） | 把 Changes 变成 PR 式 review：点行或拖范围评论，整文件评论，Submit review | `hc send [--force] <addr> <text>`，先弹一个发送对话框选 agent、加说明；agent 忙就先确认；超过 8 KB 提示"粘贴可能慢或被某些 agent 截断"；没有 agent 就启动最常用的已安装 agent，把文本作为首条消息 | `{path, from, to, text, whole, quote}`；消息：`### path, lines a-b` + 引用行 + `Comment: …`（`mods/reviewer/dialog.js`、`main.js:605-630`） |
| **herdr-code-review**（sangit0） | Source Control + 行评论；评论总览，逐条或 Send all | `hc send --if idle <addr> <msg>`（agent 为 `done` 时不加 `--if`）；只允许 idle 或 done；超过 60000 字符拒绝；发完删除评论 | `{source{root,on}, path, line, endLine, side, base, revision, code, text, id, createdAt, sentAt}`；消息开头一句 "Please address these code review comments. Code and line numbers are snapshots…"，每条带 `Repository:`、`path:line (side)`、`Code snapshot:`、`Comment:`（`comment-model.js`） |
| **herdr-annotator**（jakub-tucek） | 原生 review，评论发给"在这个 checkout 里工作的 agent"，还能读写 GitHub PR 线程 | Rust 辅助程序调 `hc`（`src/git.rs`），发完 `pane.focus` 到该 agent；不碰 GitHub，除非用户明确点 | 评论线程 + 总说明；GitHub 写入与"发给 hc"分开（`src/github.rs`） |
| **Juhas**（rgonek） | review 提交、分支或未提交改动，一轮反馈发出去 | `exec('hc', ['send', address, message, '--json'])`；仓库里带 `skills/juhas-review-response/SKILL.md`（让 agent 知道怎么回应）；草稿跨 commit 保留原始代码 | `docs/agent-review-implementation-plan.md` |
| **Herdr Annotate**（plannotator/herdr-annotate） | **不是 Herdr App 的 mod**，是旧 herdr（TUI，0.8+）的 plugin，Rust 二进制 + Plannotator TUI | 终端文本标注、Markdown 文档和 agent 回复的评论；"send annotations as the focused agent's next message"；也有"只粘贴不发送"的 `paste-archive` | 不适用于 Herdr App |
| **Sakwa**（rgonek） | 笔记带 "Send to agent" | 未读 | – |

观察：

- 四个 App mod 全部用 `hc send` 发送，没有人用剪贴板、MCP 或写文件。所以结论 1 是社区共识，不是我们的新选择。
- 评论字段几乎相同：路径、起止行、side、正文、代码快照。都支持"整文件评论"。
- 都有"忙就确认/拒绝"的保护，只是策略不同（reviewer：确认后 `--force`；code-review：只允许 idle/done）。
- 都有"发完清空，或标记 `sentAt`"。
- **没有一个**做"点终端里的 `path:line` 跳到编辑器"，也没有"agent 主动打开文件"。这两块是 P6b 里别人没做的。
- 没有一个把 Markdown 文档作为评论对象（Plannotator 的 `annotate` 做了，见 §3）。
- 按 CLAUDE.md 规则 0，只借思路：评论字段、消息格式、忙时保护。不搬整块功能（多仓库、GitHub 线程、Rust 辅助程序、启动 agent 都不要）。要复制代码片段先问用户。

## 3. Plannotator

仓库：`backnotprop/plannotator`（只读克隆）。它是浏览器里的审阅界面，评论回到 agent 靠**每个 agent 一套插件**。

- **评论模型。** 文档和计划：`AnnotationType = DELETION | COMMENT | GLOBAL_COMMENT`，另外有编辑器模式 `selection | comment | redline | quickLabel`（`packages/ui/types.ts:23-31`）。代码和 diff：`CodeAnnotation {id, type, scope('line'|'file'), filePath, lineStart, lineEnd, side('old'|'new'), text, suggestedCode, originalCode, charStart/charEnd, tokenText, selectedText, …}`（`packages/ui/types.ts:333-360`）。`suggestedCode` 就是 GitHub 的 suggestion：评论里直接给出替换代码。还可以带 Conventional Comments 前缀（`**label (decorations):** `）。
- **序列化。** 纯 Markdown。计划：`I've reviewed this plan and have N pieces of feedback:` + 每条 `## n. Remove / Comment …` + 原文引用（`packages/ui/utils/parser.ts` 的 `exportAnnotations`）。代码：`### Lines 10-12 (new)` 标题，评论正文，`**Code:**` 围栏代码块；围栏长度比代码中最长的反引号串长（`packages/review-editor/utils/exportFeedback.ts`，`fenced()`）；文件评论是 `### File Comment`；过期评论加 `[Outdated — the code changed after this comment]`；在别的 commit 上写的评论加"Made on commit …"说明。
- **回到 agent。** Claude Code：`ExitPlanMode` 钩子拦截并等待用户决定（经典方式），或 Claude Code mod 方式，agent 结束 turn、决定作为下一条消息到达（`apps/hook/README.md`）。Codex：实验性的 `Stop` 钩子，读取 rollout transcript 提取最新计划（`apps/codex/README.md`）。OpenCode、Pi、Gemini、Copilot、Amp、Kiro、Droid 各有 `apps/*` 下的插件或钩子。`/plannotator-annotate` 在 Claude Code 里是子命令，在 OpenCode/Pi 里是事件拦截（`docs/agent-guides/annotate.md`）。
- **哪些和 agent 无关：** 评论数据模型（行范围、side、类型）、Markdown 导出格式、"文件评论 / 行评论 / 整体评论"三层、过期标记、`suggestedCode`。**哪些绑 agent：** 触发（斜杠命令、钩子）和回传（钩子的 stdout、插件事件）。
- 与我们的边界：Plannotator 能"让 agent 等待审阅"是因为钩子，我们没有也不做；我们的 mod 只在用户点 Send 时往终端粘贴，agent 不需要装任何东西。代价是 agent 不会"停下来等"，用户要自己在合适的时机发。
- `herdr-annotate` 的 Full 版用的是 `plannotator-tui`，只适用于旧 herdr 的 plugin 体系，Herdr App 的 mod 不能用。

## 4. 别的工具怎么格式化"给 agent 的代码引用和评论"

| 工具 | 做法 | 来源 |
|---|---|---|
| GitHub PR review 评论 | 字段 `path`、`line`、`side`（LEFT 删除 / RIGHT 新增或上下文）、`start_line`、`start_side`、`subject_type: line\|file`、`body`、`commit_id`。多行时 `line` 是最后一行 | docs.github.com REST "Create a review comment for a pull request" |
| Claude Code（VS Code 扩展） | 选区自动附带；`Option+K` / `Alt+K` 插入 `@app.ts#5-10`（官方文档写的是 `#5-10`，不是 `#L5-10`）；对话记录里显示 `Selected N lines from <file>`。CLI 靠本机 MCP 服务器 `ide` 读选区 | code.claude.com/docs/en/ide-integrations |
| Zed agent panel | "add selection to thread"（`cmd->`），粘贴多行代码时自动变成带文件上下文的 @ 提及；具体语法文档没写；外部 agent（ACP）能否收到未写明 | zed.dev/docs/ai/agent-panel |
| VS Code Copilot Chat | 输入 `#` 选文件、符号、终端输出等上下文；我查的页面没有 `#selection` 或行范围语法 | code.visualstudio.com/docs/copilot/chat/copilot-chat-context |
| aider | `/add` 把文件放进对话；`/copy-context` 导出 Markdown；`--watch-files`：文件里写 `AI!`（要求修改）或 `AI?`（提问）的一行注释，aider 监视磁盘上的文件；"任何保存文件的编辑器都行" | aider.chat/docs/usage/commands.html、…/watch.html |
| Cursor | 没有查到官方页面，**未核实**，不写 | – |
| Plannotator、herdr-reviewer、herdr-code-review | 都是 Markdown：标题带路径和行，代码用围栏引用，`Comment:` 或正文 | §2、§3 |

结论：

- **所有 agent 都会读的是纯文本 Markdown。** `@file#5-10` 这类 @ 提及是各家自己的语法，Claude Code 认，别家未必认，不能作为通用格式；但裸的 `path:5-10` 在所有 agent 里都是可读的文字，Herdr 在终端里还会把它做成可点击链接。
- 建议每条评论写成：

  ````
  ### src/a.ts:12-18 (new)
  ```ts
  12 | const x = 1;
  ...
  ```
  Comment: <text>
  ````

  开头一句说明："Code and line numbers are snapshots from when each comment was saved; verify them against the current files."（取自 herdr-code-review，对 P5 的 old/new 两侧尤其需要）。
- **P5 diff 与 P6b 编辑器的差别只在 `side`：** diff 有 old/new 两侧，编辑器只有当前文件。数据里 `side` 对编辑器固定为 `new`（或省略），格式不用分叉。
- **Markdown 评论**也是 `path:line`，引用的是源码行（viewer 默认就打开源码，§4.8）；渲染视图的评论要靠 `TextViewSelection.range` 映射回源码，映射不上就不允许在渲染视图里评论（Plannotator 另存一份 `markdownPreview` 引用文本，我们不必）。
- 选区发给 agent（不是评论）是同一格式的退化形态：`path:lines` + 围栏代码，没有 `Comment:`。

## 5. 送达方式比较（agent 无关性）

| 方式 | 怎么做 | agent 无关 | 优点 | 风险 |
|---|---|---|---|---|
| A. `hc send` | Herdr 自带；粘贴 + Enter；等用户草稿 | 是 | 不碰剪贴板和焦点；有 `--if idle`、`--force`、`--json`；社区四个 mod 都用；远程 space 也能用（`on` / `machine/t7`） | 总会按 Enter；agent 在 working 时消息会排队或打断，各 CLI 不同；blocked 时默认拒绝 |
| B. 剪贴板 + `terminal.paste`（本仓库现状） | 写剪贴板，聚焦目标 pane，粘贴 | 是 | 不按 Enter，用户可以改了再发；适合 `@path` 引用 | 占用户剪贴板和焦点；要延迟还原；多行文本在不同 CLI 里的表现没验证 |
| C. 写文件，只发路径 | 评论写成 `review.md`（项目外的临时位置，或用户指定位置），发一句 "Read <path>" | 是（agent 都能读文件） | 不受长度限制；agent 可以事后重读；Juhas 的做法类似（带一个 skill 让 agent 知道怎么回应）；`hc put` 可送到远程机器 | 要选文件放哪里（不要弄脏项目），要清理；Herdr 的 `fs/promises` 只能写 `~/.config/herdr-app`（`CLAUDE.md`），写不到项目里 |
| D. 系统剪贴板，让用户自己粘 | 只复制 | 是 | 最稳 | 多一步操作 |
| E. MCP / 钩子 | 每个 agent 各配一套 | **否** | 能做到"agent 等待审阅" | 违反约束，不做 |

要点：

- **忙的 agent。** `AgentInfo.status` 有 idle / working / blocked / done。四个 mod 的策略：reviewer 在 working 或 blocked 时先确认再 `--force`；code-review 只允许 idle / done。建议默认：idle、done 直接发；working 弹确认（"It is working. Send anyway?"，复用共用确认框）；blocked 不给发（会回答它的对话框）。`hc send --if idle` 能挡住"看状态到发送之间状态变了"的竞态。
- **长度。** herdr-reviewer 在 8000 字符以上提示"可能慢或被某些 agent 截断"（`dialog.js:156`），herdr-code-review 硬限 60000。没有官方上限数据，也没有逐个 CLI 测过。建议：超过 8 KB 提示；更长用 C（写文件发路径）；评论条数和字数都在确认框里显示。
- **多行粘贴。** 各 CLI 对多行粘贴的处理不同（有的折叠成 "[Pasted text #1]"，有的需要 bracketed paste；Claude Code 文档里有 "Paste mode: paste directly, for code blocks, logs"）。`hc send` 的粘贴方式官方文档没写。**这是需要真机验证的一项：** 在 Claude Code、Codex、OpenCode、Gemini、Copilot 里各发一次多行 + 围栏代码 + 中文的消息，看是否原样到达、是否被误提交（首行就被当成一条消息）。
- **刚启动的 agent**：消息可能被丢弃（`hc --skill`），发送前不要对 `status` 不明或刚起的终端发。
- **发错对象**：多个 agent 时，默认当前 space 里聚焦的那个，发前可换（本仓库 `docs/REQUIREMENTS.md` §4.3 已经这么定）；对话框里显示名字和 `app`（如 `claude-code`）。
- **发完以后**：reviewer 和 annotator 都 `pane.focus` 到该 agent，让用户看到它开始工作。评论发完清空或标 `sentAt`（保留历史可选）。

## 已定（2026-11-28，按用户"基础问题照最佳实践 / VS Code 定，不用问"）

| 问题 | 定 | 理由 |
|---|---|---|
| Q1 顺序 | a：先做共用的评论模型和 formatter（纯函数，viewer 和 changes 各一份逐字节相同的拷贝，C5），再接编辑器和 diff | 用户已定 P5 和 P6b 一起设计 |
| Q2 送达 | b：发一整轮 review 用 `hc send`（带 Enter）；选区、`@path` 这类短引用"放进输入框"（剪贴板 + `terminal.paste`，不按 Enter，用户接着写） | VS Code：`Add Selection to Chat` 只放进输入框，PR review 的 `Submit review` 才发出；不碰剪贴板和焦点 |
| Q3 发给谁 | a：默认当前 space 里聚焦的 agent，发送前写出名字、菜单里可换；working 时确认，blocked 时不发并说明 | 用户直觉；`hc send` 对 blocked 默认也拒绝 |
| Q4 行号写法 | a：`path:12-18` | agent 无关（用户的硬性要求）；Herdr 的终端链接也认这种写法 |
| Q5 存哪里 | a：评论归被评论内容的主人（编辑器 → viewer，diff → changes），存在各自的 `data/<mod>/`，重启后草稿还在 | §4.0 的"主人"规则；三个现有 review mod 都保留草稿 |
| Q6 终端链接 | b：viewer 用 `link_handlers` 接所有文件；Windows 反斜杠路径点不了，写进规格 | VS Code 终端里 Ctrl+点击任何文件路径都打开编辑器；不加设置项（没人要求） |
| Q7 agent 打开文件 | a：只靠 agent 输出里的 `path:line` 链接 | 零代码、agent 无关；`herdr-app do tab.new` 要给 agent 装说明，以后看需要 |
| Q8 渲染视图评论 | a：只在源码视图 | viewer 默认就是源码（§4.8） |
| Q9 建议代码 | a：不带 | P6c 才需要，格式留扩展位 |
| Q10 真机验证 | 开工第一步：先用一个普通 shell（`cat`）验证 `hc send` 多行是不是 bracketed paste；再在用户允许时，在一个临时 tab 的各 agent CLI 里各发一条固定的多行消息 | 规则 1：开工前先做小验证 |

## 待用户决定的问题（原始列表，已按上表定下）

**Q1. P6b 是否先于 P5？**
选项：a) 先做共用模型和 formatter（纯函数，放在 viewer 和 changes 里逐字节相同的拷贝，因为 mod 间不能 import），再分别接 P6b 的编辑器和 P5 的 diff；b) 先做 P6b 的"选区发给 agent"这一个小功能，再扩成评论。
建议 a：用户已定"P6b 的评论和 P5 一起设计"（`docs/REQUIREMENTS.md` §4.8、顺序一节）。先把数据结构给用户看（§4.6 已承诺）。

**Q2. 送达用哪种？**
选项：a) 只用 `hc send`（带 Enter）；b) `hc send` 为主，另给"放进输入框"（剪贴板 + `terminal.paste`，不按 Enter）；c) 只做放进输入框，不按 Enter。
建议 b：review 一整轮用 a（对应社区做法），选区和 `@path` 这类短引用用"放进输入框"，用户接着写问题。

**Q3. 发给哪个 agent、忙时怎么办？**
选项：a) 默认当前 space 聚焦的 agent，working 时确认、blocked 时禁用；b) 只允许 idle / done，其它一律拒绝；c) 总是弹选择框。
建议 a（和 reviewer 一致），发送前显示名字，菜单里可换。

**Q4. 格式里的行号写法？**
选项：a) `path:12-18`（裸文字，任何 agent 能读）；b) `@path#12-18`（Claude Code 语法）；c) 两者并存。
建议 a。b 只对 Claude Code 有意义，违反"agent 无关"。

**Q5. 评论存在哪里、要不要持久？**
选项：a) 存在各 mod 自己的 `data/<mod>/`，P5、P6b 各存一份、格式相同；b) 共享状态 `shared("<主人>.<键>")`（§4.0 规矩 3：一个键只有一个 mod 写）；c) 只在内存里。
建议 a：评论归"被评论的那个文件所在的 mod"（编辑器内容归 viewer，diff 归 changes，§4.0 的"主人"规则）；发送汇总由发起的那个 mod 做。重启后保留草稿（三个现有 mod 都保留）。

**Q6. 终端链接点开的行为？**
选项：a) 只用 `link_handlers` 声明 `.md` 等文件后缀；b) 声明所有文件；c) 先不做，只做"agent 打开文件"。
建议 b 但放在 viewer 里并可配置（`awsome-config`）；Windows 反斜杠路径点不了，要在规格里写明。

**Q7. "agent 打开文件"做不做？**
选项：a) 只靠 `path:line` 链接（零代码）；b) 再加 `herdr-app do tab.new --mod awsome-viewer --props …`，并在文档或安装的 skill 里告诉 agent；c) 不做。
建议 a，b 视使用情况再加。b 需要 agent 的 shell 里有 `herdr-app`，且 agent 要知道这条命令，会引入"给 agent 装说明"的问题。

**Q8. Markdown 渲染视图里能不能评论？**
选项：a) 只在源码视图评论；b) 渲染视图也能，靠 `TextViewSelection.range` 映射回源码行。
建议 a（viewer 默认就是源码，§4.8），b 以后再说。

**Q9. 要不要带 `suggestedCode`（"建议改成这样"）？**
选项：a) 不带，评论只有文字；b) 可选字段，格式里写成 diff 或围栏代码。
建议 a。P6c（AI 改代码）才需要，现在不加字段，格式留扩展位。

**Q10. 真机验证谁来做？**
§5 的多行粘贴要在你装的各个 agent CLI 里实测。建议先做一个只发一条固定多行消息的小验证（规则 1：每个功能开工前先做小验证），结果写进 `docs/REQUIREMENTS.md`，再定 Q2。

## 来源

Herdr 官方（本地）：
- `herdr-app/defaults/AGENTS.md`：`hc` 说明（1293）、`terminal.paste`（662）、终端选区（676-686）、`tab.new`（609-613）、mod 命令和 `nextCommand()`（932-936）、"Terminal link handlers"（974-1000）、`herdr-app do` 例子（730-745）、`watchFolder`（1256）
- `herdr-app/defaults/herdr.d.ts`：`hc`（17）、`exec`（14）、`LinkClick`（462-483）、`AgentInfo`
- `gpui-kit.d.ts`（安装目录，生成文件）：`EditorState`（约 21555-21600）、`TextViewSelection`（约 20757-20779）
- `hc --help`、`hc send --help`、`hc keys --help`、`hc put --help`、`hc read --help`、`hc --skill`（herdr-core 自带手册）

本仓库：
- `mods/awsome-filetree/main.js:172-190`（`sendToAgent`）
- `docs/REQUIREMENTS.md`：§4.0、§4.6（P5 说明）、§4.8（决定的经过）、§4.4a（搜索，打开结果走 `awsome-viewer.requests`）

第三方 Herdr mod（均只读克隆，未运行）：
- https://herdr.dev/mods（目录页，300+ 项，多数无描述）
- https://github.com/vytasgavelis/herdr-reviewer：`mods/reviewer/dialog.js`、`ask.js`、`main.js`
- https://github.com/sangit0/herdr-code-review：`mods/tabbed-changes/comment-model.js`、`comments.js`
- https://github.com/jakub-tucek/herdr-annotator：`README.md`、`mods/annotator/main.js`、`src/git.rs`
- https://github.com/rgonek/Juhas：`README.md`、`docs/acceptance.md`、`mods/juhas/main.js`
- https://github.com/plannotator/herdr-annotate：`README.md`（旧 herdr plugin，不是 App mod）

Plannotator（https://github.com/backnotprop/plannotator，只读克隆）：
- `packages/ui/types.ts`（`AnnotationType`、`CodeAnnotation`）
- `packages/review-editor/utils/exportFeedback.ts`、`packages/ui/utils/parser.ts`（`exportAnnotations`）
- `apps/hook/README.md`、`apps/codex/README.md`、`docs/agent-guides/annotate.md`

其它工具文档：
- https://docs.github.com/en/rest/pulls/comments（创建 PR review 评论的参数）
- https://code.claude.com/docs/en/ide-integrations（选区、`@file#5-10`、`ide` MCP 服务器）
- https://code.claude.com/docs/en/interactive-mode（多行输入、Paste mode）
- https://zed.dev/docs/ai/agent-panel（add selection to thread）
- https://code.visualstudio.com/docs/copilot/chat/copilot-chat-context（`#` 上下文）
- https://aider.chat/docs/usage/commands.html 、https://aider.chat/docs/usage/watch.html（`/add`、`/copy-context`、`AI!` / `AI?`）

未核实、不写进结论：Cursor、Codex、OpenCode、Gemini、Copilot 各自对多行粘贴和 `@path` 的具体行为；`hc send` 是否使用 bracketed paste；Windows 上 `herdr-app` 是否在 agent 的 PATH 里。
