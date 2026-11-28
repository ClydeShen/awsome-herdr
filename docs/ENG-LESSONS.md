# 工程教训（程序化验证优先于文字约束）

> 原则（用户 2026-11-28）：**能用程序验证的，就不写成文字约束**。每条教训先问"能不能写成检查"：能，就写检查，并且在 `scripts/check-checks.py` 里故意造一次错，确认它拦得住；不能，写明为什么不能，以及手动怎么做。界面方面的教训在 `docs/UI-LESSONS.md`，这里是工程和流程方面的。
>
> 规则只有"错误"和"关闭"两档，没有"警告"：没人处理的警告等于没有规则。关闭的规则在 `.oxlintrc.json` 里逐条写了原因。

## 怎么跑

| 什么时候 | 命令 | 管什么 |
|---|---|---|
| 每次提交（`.githooks/pre-commit` 自动） | `python scripts/ui-check.py` | 界面规则、共享副本、一键一写者、Git 只由 changes 写、定时器回调、换行、虚拟列表行里的事件…… |
| 每次提交（自动） | `sh scripts/lint.sh` | `oxlint`（未定义的名字、导入不存在的名字、未使用的变量、循环导入……）+ `oxfmt --check`（格式、LF） |
| 每次提交（自动） | `node --test tests/` | 纯函数的单元测试 |
| 改了某个 mod | `herdr-app check mods/<mod>` | Herdr 真正加载一次；lint 看不出的运行时问题 |
| 改了检查本身 | `python scripts/check-checks.py` | 对每个检查故意造一次错，确认拦得住 |
| 装进正在用的 Herdr | `sh scripts/live-sync.sh <mod>…` | 先 check、拒绝带探针的代码、备份、只拷改动、移走多余文件、核对 live 和仓库一致、`status` 没有错误 |

## 教训和对应的检查

| # | 教训（意图层：下次在别处也能认出来） | 这次的例子 | 程序化的检查 |
|---|---|---|---|
| E1 | 写文件时，工具链会悄悄改字节：换行（CRLF）和转义（成对的反斜杠被合并） | Python 文本模式写出 CRLF；heredoc 里的 `\\n` 变成真换行、`\b` 变成退格；C8 的正则在命令里改不动，因为 `\\{` 被合并成 `\{` | `oxfmt --check`（JS/JSON 的 LF 和格式）、C19（所有被跟踪的文本文件里没有 `\r`）。手动：改文件用 Edit / Write 工具，JS 里要反斜杠用 `String.fromCharCode(92)` |
| E2 | 用脚本整体重写结构化文件，会把格式也一起换掉，产生和改动无关的大 diff | `json.dumps` 重写 `icons.json`、`tokens.json`，一次 300 多行 diff | `oxfmt` 统一了 JSON 的格式：之后任何写法再跑一次 `oxfmt`，结果都相同，`--check` 拦下没格式化的 |
| E3 | 拆文件、挪代码时，名字会丢：用到但没定义，或者导入一个对方没导出的名字 | 拆分后的 `fullStamp`、`collator` 没定义；`PANEL` / `HISTORY` 导入了不存在的导出（只有 `herdr-app check` 看得出） | `oxlint` 的 `no-undef`、`import/named`；`herdr-app check` |
| E4 | 改完留下没用的东西 | 拖拽代码里导入了没用的 `setShared`；20 处未使用的变量 | `oxlint` 的 `no-unused-vars` |
| E5 | 检查器自己会失灵，而且是静默的 | C8 只认写在一行里的菜单项；格式化后会全部漏掉。放宽后立刻查出 3 个没登记的图标 | `scripts/check-checks.py`：每个检查一个故意造错的用例（含"跨多行"的写法） |
| E6 | 往正在用的环境里装半成品，或者留下临时探针 | 子代理还在改的时候，把仓库的 `main.js` 拷进 live，Files 面板坏了约一分钟 | `scripts/live-sync.sh`：先 `herdr-app check`，代码里有 `probe-` 就拒绝，装完核对 live 和仓库一致、`status` 没有错误。手动：撤探针从注入前的备份恢复，不从仓库拷 |
| E7 | 往一个程序里送键之前，先确认它在什么状态 | Codex 停在自己的"更新"对话框上，Herdr 报状态 `null`；送进去的回车选了"Update now" | P5/P6b 的发送规则写成纯函数并测试（只在 `idle` / `done` 时发）。手动：后台起的终端先 `hc read` 看屏幕，不替用户回答 agent 自己的对话框（记忆 `read-screen-before-sending-keys`） |
| E8 | 解析外部工具的输出时，先看一眼真实的样子，不凭想象写 | 以为 `hc get` 的 `status` 是字符串，其实是 `{app, state}`；测试脚本因此误判 | 解析写成纯函数，用真实输出做测试数据（`search-parse.js` 用的是真实的 `rg --json` 输出） |
| E9 | 判断"装没装"要用将来运行它的那个环境 | Git Bash 里的 `rg` 是一个 shell 函数，Herdr 的 `exec` 看不到；先后两次结论相反 | 手动：从 Herdr 的角度查（`hc exec`、探针里的 `exec`），不看自己 shell 的 `command -v` |
| E10 | 子代理会照着错误的前提去做 | 审计说"着色每 16 毫秒重绘一次"，实际只是定时器，重绘只有一次 | 手动：派活前自己读一遍相关代码；给子代理的说明里写"代码和描述不符就停下报告"（这次就是这样拦下的） |
| E11 | 警告会被忽略 | eslint 时代只开了 `no-undef`；这次全开后一次查出 63 个问题 | 规则只有错误 / 关闭两档（`.oxlintrc.json`） |
| E12 | 大文件会越长越大 | `filetree/main.js` 格式化后 1980 行 | `max-lines`：普通文件 800；超过的单独登记当前值，只许减少 |
| E13 | 虚拟列表的行里注册事件，整个列表静默空白 | P4b 踩过一次（CLAUDE.md 的坑） | C20 |
| E14 | 定时器回调是 `async` 时，`cx` 在第一个 `await` 后就失效 | config 的 `waitActive` | C17（格式化后会跨行，`check-checks.py` 有跨行的用例） |
| E15 | 一个共享键被几个 mod 写，状态会互相覆盖 | 重构前的多处 | C18 |
| E16 | 在用户正在用的窗口里做会打断人的测试 | 测试时在用户窗口开了一个标签 | 手动：要起终端用 `hc run --bg`（不进窗口）；改主题、开对话框之前先说一声 |

## 还不能程序化的（以及原因）

- **渲染里做副作用**（`setShared`、`run`、`exec`、改 `InputState`）：要知道一段代码是不是在 `render` 的调用链里，需要数据流分析，正则做不准。现在靠 `follow` / `later` 的写法（MOD-STANDARDS）和 code review。
- **窗口不活跃时还在跑的定时器**：只能在 live 里量（BASELINE 的定时器审计），不能静态判断。
- **对话用中文**：是沟通约定，不是代码。
