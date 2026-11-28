# 各 agent CLI 对"括号粘贴 + 紧跟回车"的处理

调研日期：2026-11-28。只读网络调研。多数 CLI 没有官方文档讲这件事，下面的结论主要来自 issue、论坛和 Herdr 自己的文档/提交，**官方明确承诺的很少**；没查到的一律标"未验证"。

背景：`hc send` 发出 `ESC[200~` + 文本 + `ESC[201~` + `\r`，一次写入。

## 结论先行

| CLI | 括号粘贴 (2004) | 粘贴后紧跟回车 | 已知问题 | 来源 |
|---|---|---|---|---|
| Claude Code | 启用（有 issue 引用 `ESC[?2004h`） | 未见"回车被吞"报告；但**粘贴结束标记后同一 chunk 里还有别的键时，粘贴内容被丢弃**（2.1.252，Linux） | 该 issue 已被 stale bot 关闭，未修；对"结束标记 + `\r` 同块"是否同样丢文本，**未验证，必须实测** | claude-code #91205 |
| Codex CLI | 非 Windows 用括号粘贴；Windows 靠 paste-burst 启发式 | Herdr 文档：Windows 上 Codex 需要在回车前给一个"粘贴边界"才可靠；第三方工具称括号输入会丢 Enter | 斜杠命令的自动补全弹窗会吞第一个回车 | herdr 文档；codex PR #5585；foreman composer.py |
| Gemini CLI | 有支持（reporter 称同一输入下收文本正常） | 未见报告 | .34 版大段粘贴会自动提交（论坛，无回复，已关） | Google AI 论坛 134113；claude-code #91205 |
| OpenCode | 有支持；长粘贴折叠成 `[Pasted ~N lines]` | 未见报告（折叠后仍可提交，**未验证**） | 某些终端把粘贴切成多段导致提前提交；fork 里加了 150ms 防抖，上游是否合并**未验证** | opencode #21315；shuvcode PR #312 |
| Copilot CLI | 未查到 | 未验证 | 无直接相关 issue | -- |
| Cursor CLI | 有 | **会失败**：结束标记与回车同一次 PTY 写入时，文本进输入框但回车被留到下一个输入事件，不提交 | 官方已复现，内部修复中，无时间表（2026-07-26） | Cursor 论坛 166674；herdr #1869 |
| Kiro CLI | 未查到 | 未验证 | -- | -- |
| Antigravity (agy) | 未查到 | 未验证 | Herdr 把它列为支持的 agent | herdr 文档 |
| aider | 基于 prompt_toolkit，括号粘贴为库默认；多行输入是否换行取决于 aider 配置 | 未验证 | 未查到 aider 专属资料 | prompt_toolkit #519（间接） |
| pi / omp | 有；无标记的终端会把换行当回车 | 未验证 | Windows Git Bash 下无括号标记，多行粘贴被提前提交；作者无法复现，已关 | pi #767 |

最重要的一条：**"粘贴结束标记和回车在同一次写入"已确认会让 Cursor CLI 失败，Herdr 自己因此改了做法（见下）。** 对 Claude Code，同一类输入解析问题有报告但未针对 `\r` 验证。

## 逐个说明

### Herdr 自己（先看这个）
- Herdr `agent prompt` 文档：写入文本 + 延迟的回车，作为一次有序提交；遵守终端当前的括号粘贴模式；`pane run` 同理（https://herdr.dev/docs/preview/agent-automation/ ，2026-11-28 读取）。`pane send-text` 只发文字、不提交。
- 提交 `bb29eed`（herdr 仓库，2026-07 底）：agent prompt 现在先发文本（含括号包裹），**约 300 ms 后**（`AGENT_PROMPT_SUBMIT_DELAY`）再单独发回车；CHANGELOG："Agent prompts now wait briefly after sending text before pressing Enter"（#1878）。`send_paste` 路径没改。
- herdr #1869（2026-07-25 开，07-27 关）：维护者不愿为每个 CLI 打补丁，认为 `bb29eed` 是通用改进；Cursor 上游修复仍更重要。
- 文档："On Windows, Codex receives a paste boundary before Enter so submission does not depend on prompt size."
- 含义：Herdr 官方的做法就是"粘贴，延迟，再回车"。我们验证过的 `hc send`（粘贴 + `\r` 紧跟）与 `agent prompt` 的当前做法**不是一回事**。`hc send` 具体走哪条路径（`send_paste` 还是 agent prompt）我没有查到，未验证。

### Claude Code
- 官方文档 terminal-config 只讲 Enter 提交和换行键，未讲括号粘贴和时序（https://code.claude.com/docs/en/terminal-config ，未见相关段落）。
- claude-code #91205（2026-09-01 开，2.1.252，2026-11-05 stale 关闭）：Claude Code 启用 `ESC[?2004h`；`ESC[200~X ESC[201~` 后面同一 chunk 还有字节时，粘贴内容丢失，只留后面的键；块分开则正常。作者建议"遇到 201~ 先 flush，再继续解析剩余字节"。reporter 称 Codex、Gemini 同输入正常。
- 这对我们很关键：`ESC[201~\r` 恰是"结束标记后同块有字节"的形态。但该 issue 测的是普通字符和空格，`\r` 是否同样触发，**未验证**。
- 长粘贴折叠为 `[Pasted text #N +M lines]`：存在（#85654 标题提到）；折叠后仍可提交，但 issue 称折叠粘贴里的斜杠命令不会被当命令派发，而是作为消息提交。
- 其他：#73157（2026-07，Windows Terminal，2.1.198）和 #47658（2026-04，mintty，2.1.105）是**终端没发括号标记**导致换行当回车；我们显式发标记，不属此类。#52812（v2.1.119，macOS）称 tmux pane 内 REPL 忽略所有提交键，包括括号粘贴 + 回车，结果未见后续，**未验证**。
- tmux 侧：社区指南（含 amux 等）称 `load-buffer` + `paste-buffer -p` 对 Claude Code 是一次原子粘贴，内嵌换行不会提前提交；`send-keys` 文本和 Enter 同次发送可能被当成多行粘贴而不提交，建议文本发完 sleep 约 0.1s 再单独发 Enter（社区经验，非官方）。
- 载荷里若含 `ESC[201~`，会提前结束粘贴并截断提示（某工具文档）。

### OpenAI Codex CLI
- 没有官方文档讲括号粘贴时序。设计文档 `docs/tui-chat-composer.md`（openai/codex 仓库）讲 paste-burst：给不可靠括号粘贴的终端（尤其 Windows）用，字符间隔过紧则视为粘贴，期间 Enter 当换行。
- 提交"increase paste burst char interval on Windows to 30ms (#9348)"：8ms 太紧，检测失败会导致 Enter 提交。
- PR #5585（2025-10，未合并，2025-11-20 关）：Windows 大段粘贴中途掉出粘贴状态而提前提交；提出 180ms 基础窗口 + 按大小加 160/320ms。说明 Windows 大粘贴确有时序问题。
- foreman 的 composer.py（第三方）：斜杠补全弹窗吞回车，需要额外回车；另一第三方称括号输入会丢 Enter，改发普通 Enter（未能直接核实原文）。
- 结论：**风险最高的是 Codex on Windows**，Herdr 已为此做专门处理；我们的 mod 运行在 Windows 上。

### Gemini CLI
- 无官方文档。论坛 134113（2026-03-18，.34，无回复，2026-11-05 关）：大段粘贴在回车前自动执行，中英混排常见。OS 未说明，原因未明。
- #91205 reporter 称 Gemini 对"粘贴后接字符"处理正常。
- 回车是否可靠：未见报告，未验证。

### OpenCode (sst / anomalyco)
- 长粘贴折叠为 `[pasted ~N lines]`（#21315，v1.2.27）。
- fork shuvcode PR #305/#312：某些终端（MobaXterm）把大粘贴切成多段括号序列，换行触发提交；加 150ms 防抖。上游未验证。
- #13800：Windows 11 下 Ctrl+V 在 TUI 不粘贴（剪贴板读取，与我们的路径无关）。
- 长度上限：未查到。

### Cursor CLI
- 论坛 166674（2026-07-25，CLI 2026.07.23，Linux/Ghostty）：Herdr 发 `ESC[200~…ESC[201~\r` 一次写入，文本进框但不提交；变通：再发一次 `enter` 键；官方 2026-07-26 复现，称分析"spot on"，内部已报，无 ETA。
- 之后 Herdr 的 300ms 延迟让 reporter 在其环境修复，但 Herdr 说 Cursor 上游修复仍是主要的。Cursor 当前版本是否已修：未验证。

### Copilot CLI / Kiro CLI / Antigravity / aider / pi
- Copilot CLI：Shift+Enter（Kitty 协议）换行，`/terminal-setup` 配置 VS Code（GitHub changelog 2025-10-17）。括号粘贴无资料。
- Kiro、Antigravity：没找到任何相关资料。
- aider：无专属资料。
- pi（badlogic/pi-mono，现 earendil-works/pi）：#767 见上表。是否有 `[paste #N]` 折叠和大小阈值：未验证。

### 大粘贴行为汇总
- Claude Code、OpenCode 会折叠为占位符，仍可提交（Claude 的细节见上）。
- 多数 CLI 没公布上限。Windows 上 Codex 和切片粘贴类终端对大小敏感（Herdr 文档的"submission does not depend on prompt size"侧面印证）。
- ConPTY：Herdr 文档仅 Codex 一条；没有查到其他 CLI 的 ConPTY 专门说明。

## 编排工具的通行做法
- tmux：`load-buffer` + `paste-buffer -p`（带括号），**Enter 单独 `send-keys`，之间 sleep 约 0.1s**；`send-keys -l` 发文本再同次带 Enter 不可靠。来源：多份社区 tmux skill（来源质量一般）。tmux-users 邮件列表还有"paste-buffer 在应用没开 2004 时直接写原始转义"的讨论，所以只对已开 2004 的应用用 `-p`。
- Herdr 官方：300ms 延迟再回车（见上），是目前最权威的一份参考。
- claude-squad、Zellij：本次没有查到可引用的原始资料，未验证。

## 对我们的建议
1. **不要假设"粘贴 + `\r` 同块"对所有 CLI 安全。** 已确认失败：Cursor CLI。高风险待实测：Claude Code（同 chunk 丢粘贴的 bug 形态相同）、Codex on Windows。
2. **最稳的形态是 Herdr 官方的形态：粘贴和回车拆成两次写入，中间约 300ms。** 这是 Herdr 的事，`hc send` 是 Herdr 的，不是我们的。建议：先确认 `hc send` 当前走哪条代码路径（`send_paste` 未改，可能没有延迟）；若是，向 Herdr 提 issue，请求让 `hc send` 与 `agent prompt` 一样延迟回车，或用 `herdr agent prompt`/`pane run` 替代。
3. **我们能做的（不碰 Herdr）：** 在 mod 里先发文本，用 `hc` 的 send-keys 类命令在 300ms 后单独发 `enter`，前提是 mod 能调用 `exec` 且有可用的延迟手段（运行时没有 `setTimeout`，可能要靠 `exec` 里 sleep 或 Herdr 提供的延迟接口，**需确认**）。是否要做，请用户决定（对"不加未要求的功能"的约定）。
4. **是否需要按 CLI 区分的兜底：** Herdr 维护者明确不想做 per-CLI 补丁，我们也应保持统一做法：对所有 CLI 都"拆开 + 延迟"，不为单个 CLI 写分支。
5. **发送后检查：** 参考 Herdr 的 `agent_prompt_stalled`——提交后观察状态是否进入 working，超时再补一次单独的回车，避免重复提交需先读屏确认。
6. **实测清单（我们的机器，Windows）：** Claude Code、Codex、Gemini、OpenCode 各发一段多行文本，分别测"同块 `\r`"和"延迟 300ms 回车"；再测 3 KB 以上的长文本。结果记录后再定。
7. 载荷中如含 `ESC[201~` 要先剔除，否则会截断。

## 我们的决定（2026-11-28，Opus 核对后）

- 实测（本机，`hc run --bg` 起一个不进窗口的 `sh`，先打开括号粘贴、raw 模式下 `od -c` 原样打印）：`hc send` 发的是 `ESC[200~` + 文字（换行是 `\n`）+ `ESC[201~` + `\r`。也就是说**它用括号粘贴**，多行不会被逐行提交；但看不出粘贴和回车是不是同一次写入（Cursor CLI 的已知 bug 正好卡在这里）。
- 发送仍然只用 Herdr 自己的 `hc send`（四个现有 Herdr review mod 的共识，agent 无关）。**加一层不分 CLI 的兜底**：`hc send --json` 会回报这次发送有没有开始一个新回合；约 1.5 秒内没有开始，就补一次 `hc keys <t> enter`。多按一次回车，在空输入框里对所有 CLI 都是无事发生，所以不会重复发送。这对 Cursor 的 bug 和 Windows 上 Codex 的时序问题都有效，不需要为某个 CLI 写分支。
- 超过约 8 KB 提示一下（herdr-reviewer 的做法）；不分段发。
- 还要真机确认的：上面的兜底在各个 CLI 上真的生效（见本文件的清单），需要用户同意后在后台终端里实测。

## 真机实测（2026-11-28，用户选了 Claude Code、Codex、Antigravity、oh-my-pi）

每个都用 `hc run --bg` 起后台终端（不进窗口），等 Herdr 报 `idle`，`hc send --json` 发一条固定的 3 行消息（要求只回复 OK），测完关掉。

| CLI | 结果 |
|---|---|
| Claude Code 2.1.332 | 3 行作为一条消息收到，提交一次，回复 OK。`hc send` 回 `started: true`，1.5 秒后 `working`。在 `working` 时多按一次回车（脚本误触发的兜底）**没有造成重复提交或空消息**：兜底回车是安全的。 |
| Antigravity CLI 1.5.18 | 同上：一条消息、提交一次、回复 OK；不需要兜底。 |
| Codex 0.166.0 | **没测成**：启动时先后弹"有新版本（Update now 默认选中）"和"是否信任这个文件夹"两个对话框，这期间 Herdr 报的状态是 `null`（不是 idle）。第一次测试脚本在状态未知时发了消息，回车落在 Update 对话框上，Codex 随即退出；事后核对版本仍是 0.166.0、文件没变、没有安装进程在跑，没有造成改动。信任文件夹会永久写进用户的 Codex 设置，没替用户选，按 Esc 退出。 |
| oh-my-pi | 本机没装（Herdr 的 agent 列表标为未安装，PATH 里也没有 `omp`）。 |

**由此定下的发送规则**（写进 P5 / P6b 规格）：
- 只在 Herdr 明确报 `idle` 或 `done` 时发送；状态未知（`null`，比如 agent 正停在自己的启动对话框上）或 `blocked` → 不发，说明原因（`Codex is not ready`／`… is waiting for you`）；`working` → 先确认。原因：未知状态下的回车可能替用户在 agent 的对话框里做了选择（这次实测就是）。
- `hc send` 回 `started: true` 且随后进入 `working` 就算送达；1.5 秒内没有进入 `working` 才补一次回车。
- Herdr 从终端发送时会给消息包一层 `<hc from="t…">…</hc>`（agent 能看出是谁发的）；从 mod 发送时有没有这层，开工时再看。
