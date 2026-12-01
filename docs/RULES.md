# 规则

这是仓库里**唯一**的规则文档。程序检查得了的规则不在这里写第二遍（看 `npm run check` 的报错信息）；这里只有三类东西：检查不了的人工规则、Herdr API 的事实、界面判断的意图。需求和决定在 `docs/REQUIREMENTS.md`，给代理的工作方式在 `CLAUDE.md`。

## 原则

1. **程序验证 + 钩子触发 >> 文字规则。** 一条规则要么被检查把关，要么写在本文件里并写明"为什么检查不了"。已经有检查的规则，不在任何文档、提示词里再写一遍。
2. **基线只许减少。** 带基线的检查（长句、写死的颜色、定时器登记、文件行数……）不许新增；要放宽先问用户，并在提交说明里写明。不许为了让检查通过去关检查、放宽阈值。
3. **每个检查都在 `scripts/check-checks.py` 里有一个故意造错的用例**，证明它拦得住；新检查先在仓库副本里造错确认能拦住，再合入。检查自己会静默失灵（格式化后跨行、只认一行写法……）。
4. **一条规则变成检查，就在同一个提交里从本文件删掉。** "待程序化"里的条目实现后同样删除。
5. 规则只有"错误"和"关闭"两档，没有"警告"；关闭的规则在 `.oxlintrc.json` 逐条写了原因。
6. 用户每纠正一次界面问题，就在"界面判断的意图"里补一条：先写用户的意图和我思路上的错（能在别的功能上认出来的那一层），具体的错只作例子；能程序化的同时加检查。

## 检查工具的分工

一类问题只归一个工具管，规则不重复开（重叠的那一方关掉，并在配置里写明归谁）。全部工具是项目的 `devDependencies`，入口都在 `package.json` 的 `scripts`：`npm run check` 跑全部（提交前钩子自动跑），`npm run check:checks` 对每个检查故意造错，`npm run sync -- <mod>` 装进正在用的 Herdr。

| 工具（`npm run …`） | 管什么 | 不管什么（归谁） |
|---|---|---|
| oxfmt（`format`、`lint`） | JS、JSON 的格式和 LF | 内容对错；Markdown 不格式化 |
| oxlint 内置规则（`lint`） | 单个文件里：未定义的名字、未用的局部变量、导入对方没有的名字、可疑写法、性能 | 模块之间的环（dependency-cruiser）；代码异味（sonarjs） |
| sonarjs，经 oxlint 加载（`lint`） | 代码异味：复杂度、嵌套、正则回溯等，173 条不需要类型信息的规则；4 条大的用基线 | oxlint 已有的 7 条（关掉）；要类型信息的规则 |
| dependency-cruiser（`deps`） | 模块图：不跨 mod 导入、不成环、mod 只用 Herdr 给的模块 | 单文件写法（oxlint）；没人用的导出和文件（Knip） |
| Knip（`unused`） | 没人用的文件、导出、依赖 | 模块图（dependency-cruiser）；文件内的错（oxlint） |
| `scripts/ui-check.py`（`ui`） | 项目的数据和界面规则：设计令牌、图标含义、规格和代码对得上、共享副本、一个键一个写者、Git 只由 changes 写；md / py / sh 的 LF | JS、JSON 的 LF 和格式（oxfmt）；单文件的语法规则（逐步迁进 oxlint 的项目规则） |
| Node 测试（`test`） | 纯函数的行为（规格的可执行版本） | |
| `herdr-app check`（`mods`，只查有改动的 mod） | 在 Herdr 里真正加载一次，看运行时错误 | 静态规则 |
| commitlint（`commitmsg`，提交信息钩子） | 提交说明的格式（Conventional Commits） | `footer-leading-blank` 关掉：正文里以 `词:` 开头的行会被误认成脚注 |

加一条新规则：先按上表定归哪个工具；在 `scripts/check-checks.py` 加一个故意造错的用例；从本文件删掉它的文字。

## 规则

写法：规则本身，然后 `（人工：为什么检查不了；来源）`。来源编号：R = 官方 mod 标准的条目（R<节>.<序号>），L = 界面教训，E = 工程教训，I = 意图，CLAUDE-n = 旧 `CLAUDE.md` 的规则编号，§ = `docs/REQUIREMENTS.md`，记忆:x = 用户记忆文件；旧文档都在 git 历史里。

### mod 结构与生命周期

- 副本级的状态放在实例上（`constructor` / `init`），不放模块级可变变量；确实要跨副本缓存的，写注释说明（人工：能抓到顶层副作用，抓不到"这个状态是不是副本级"；R1.5 / R1.2）。
- `cx` 不存起来以后再用，每个回调用自己拿到的 `cx`（人工：只有"异步定时器回调"这一种形态被检查，其它形态要看数据流；R1.6 / E14）。
- 一个 mod 只做一个想法；除非请求需要，不动其他 mod（人工：判断，`max-lines` 只防文件膨胀；R11.6 / R11.7）。
- 一个功能归"它作用的数据"的主人 mod，不是按功能名字放；新功能开工前先查 §4.0 的"谁拥有什么"，已有主人的部分不重做（人工：判断；L24 / I11）。
- mod 只消费外部工具和别的 mod 的成果、呈现结果，不为项目的工具（formatter、linter……）负责，不造 git、不做 Format Document；每个功能的规格先写"边界"一段（人工：程序只拦已知程序名和 Git 写命令，"该不该做这个功能"是判断；§4.0 / CLAUDE-1）。
- 区域 mod 只画自己的块；服务 mod 用 props 调用、不懂调用方的业务；资源 mod 只读；单独装一个 mod 也能用，借别的 mod 的功能只靠 `mods/<名>/mod.json` 在不在（人工：设计判断，拔掉测试尚未自动化；§4.0 规矩 1）。
- 逐字节相同的拷贝只给纯代码（没有运行时状态、不画界面外的东西）；有状态的东西要么是一个 mod，要么各自实现（人工：程序保证"相同"，保证不了"纯"；§4.0 规矩 4）。
- 设置都走 `awsome-config`：该不该成为设置是判断，成为设置就在 `mod.schema.json` 描述、值写在 `mod.json` 的 `settings`（人工：判断；CLAUDE-3）。
- 用户的外观覆盖属于 `settings.json`，不属于 mod；用户设置用 `settings()` 读（人工：判断；R9.5）。
- 不写覆盖别的模块契约的防御代码：`try/catch`、`?.`、`?? 默认值`、存在性检查；宿主 API 的字段在 `.d.ts` 里必有就不兜底（人工：整体禁不了，现有上百处；记忆:trust-contracts）。
- 添加别人的 mod 之前，如果它访问网络、运行程序（`exec`、`hc`）或读文件夹之外的文件，要告诉用户（人工："告诉用户"是人；R12.3）。
- 不编辑 `AGENTS.md` 和 `.d.ts`（Herdr 会重写它们）；随 Herdr 发布的 mod 只读，要改先 `mod.clone`（人工：`herdr.d.ts` 不在仓库里；R11.8 / R11.9）。
- 只做所有 Herdr 支持的 agent 都能用的功能：菜单只用 Herdr 自己的命令，不为某个 agent CLI 写分支（人工：功能该不该做是判断；记忆:agent-agnostic）。
- mod 的名字出现在布局、共享状态的键、`props`、图标路径里，改名要一起改；每个 mod 在 `data/<mod>/` 记住自己的状态，所以"换了名字就坏"往往是状态不同（人工：状态不同只能在 live 里发现；CLAUDE 坑）。
- 快捷键只以 `keys.json` 为单一真源，不双写进 `mod.json`；已在界面用 `localStorage` 记住的开关不再设 `default.*` 项，随仓 `mod.json` 只留非默认覆盖（人工：判断；2026-12-02 Batch 2）。
- 测试测窄公共接口的可观测行为，不写 `Object.keys(mod)` 导出快照测试，也不 mock 视图 mixin 的私有 `this` 状态（人工：判断；2026-12-02 Batch 4）。

### 渲染与重绘

- `render` 里不做有副作用的事（`setShared`、`run`、`exec`、改 `InputState`、写 `localStorage`）；变化在 `render` 开头比较，经 `later` 推迟到渲染之后做（人工：要数据流分析，AST 只能覆盖直接调用和一层 `this.method()`；R2.5 / R2.1）。
- 慢的操作走 `exec` / `fetch`，不放在渲染路径里；长列表用 `ScrollHandle` 或虚拟列表，不渲染每一行（人工：数据量运行时才知道，只能实测；R2.5 / R10.6）。
- 虚拟列表需要确定的高度，否则静默什么都不画（人工：高度可能来自父组件，AST 看不出；`ui-open-check` 量实际排版尺寸才抓得到；R2.8）。
- 事件位置和 `on_size_change` 的尺寸是含缩放的窗口像素，和设计尺寸或滚动句柄的值比较前除以 `settings().zoom`（人工：AST 看不出两个值的单位；R2.9）。
- 显示 agent 列表的 mod 在 `render` 时调用 `setAgentOrder`（人工：只有 sidebar 一个，弱检查精度低；R2.6）。
- 终端菜单里的动作作用于 `target.terminal` / `target.pane`，不是当前焦点终端（人工：精度低；R5.5）。
- 自己画文字之前先问"用户会不会想复制它"，会就用 Herdr 能选中的部件（`Editor`、`TextView`），做不到先告诉用户要放弃什么（人工：判断；L18）。
- 一行信息按"最小宽度 × 最大数据"设计，窄时的办法按顺序想：更紧凑的写法 → 按优先级让位（藏起的进 tooltip）→ 最后才截断，不换行；估算字宽 11 号字约 5.6 px（人工：设计判断；L22）。
- 切换文件、Space 或 Diff 时优先命中**实例级有界 LRU 缓存**（Stale-While-Revalidate：0ms 先出缓存、后台静默校验再按需更新），避免切换瞬间先清屏闪出 `Loading…`；独立的磁盘/草稿/Git 读操作尽量并行或复用调用方已知上下文，不串行起多余探测进程（人工：性能模式判断；2026-12-02 预览与 Diff 切换卡顿教训）。

### 定时器和外部数据

- 定时器只用于数据（时钟、拉取），只按所显示内容变化的频率运行，间隔尽量长；不轮询 Herdr 已经报告的实时数据（人工："按变化频率"是判断；R3.2 / R10.2）。
- 外部数据用"到期闸门"：监视器标脏、到期、补读才动；窗口不活跃暂停，回来补读一次。暂停字段用 `window()?.active`（照官方 `files` / `changes`，用户 2026-11-28 定，不是文档写的 `visible`）（人工：程序能查有没有引用 `window()`，查不了用的是哪个字段；R3.5 / R3.8）。
- `watchFolder` 只适用于本地，远程 space 用定时器轮询；它可能失败（Linux 超过 4096 个目录、64 个监听上限），要有到期闸门轮询兜底（人工：只能在 Linux 上实测；R4.1 / R4.5）。
- 一次性动作用 `cx.timer.after`（人工：惯例；R3.7）。
- **状态收敛优先于逐事件精确追踪（拒绝过度精确）**：凡结果幂等、只需最终一致、或精确到毫秒/次数的差异超出人类感知阈值的逻辑（刷新、动画、防抖、重排、缓存失效），用粗粒度状态位（脏标记 / 是否仍有待处理工作）在自然边界检查收敛，天然合批高频事件，不维护多余的时间戳、计数锁或跨模块回调；仅对不可幂等、顺序敏感的写操作（Git 写入、文件移动/删除、撤销栈）保持精确逐条执行（人工：设计取舍；用户 2026-12-01）。
- 新增定时器、新增 `setShared` 之前，对一遍 §4.0 的性能预算：隐藏副本也在跑；单次回调同步耗时 ≤ 2 毫秒，一个 mod 的定时器合计 ≤ 2 毫秒/秒；回调里起进程或读盘的先比较（人工：耗时只能在 live 里量；§4.0 / L24）。
- 用户动作的结果先出现在界面上，磁盘在后面追（乐观更新）（人工：设计；§4.0 预算 5）。
- 监视器的事件路径要自己归一化（`\\?\` 前缀、盘符大小写）（人工：精度低；§4.0 预算 6）。
- Windows 路径先折叠斜杠再剥前缀时，须匹配 `^/+\?/`（`\\?\` 已被折叠成 `/?/`）并带 `\\?\c:\...` 单测（人工：正则顺序；2026-12-02 Batch 1）。
- 不轮询自己的状态位（如 `this.busy`）等待完成，改在 `finally` 里排空后续回调（人工：控制流；2026-12-02 Batch 3）。

### 共享状态与跨 mod

- 共享状态只传低频、面向用户意图的小数据，只在值变了才写；高频数据（指针位置、光标）留在接收事件的副本里（人工："小"和"高频"是判断；§4.0 规矩 5 / 预算 2）。
- 跨 mod 带参数的请求走 `<主人>.requests`，请求方只写自己名下那一项，`n` 用 `Date.now()`；状态键只有主人写；服务型 mod 只写 `awsome-menu.choice`（人工："只写自己名下那一项"检查不了；§4.0）。
- 装饰是可选的：filetree 的 Git 装饰 `auto/on/off`，单独装 filetree 不读 Git；别的 mod 不在时，少一个功能但不报错（人工：拔掉测试尚未自动化；§4.0 规矩 3）。
- 逐字节共享文件（`SHARED`）统一放在 `mods/<mod>/` 根目录，确保 `ui-check` C5 自动覆盖；同类规则注释出现 ≥ 3 次时迁入 `ui-check.py` 并删注释（人工：流程；2026-12-02 Batch 4）。

### 外部进程与 Git

- 起进程是主要成本：优先 `sh` / `cmd`，批量并行，不逐个文件起进程；`exec` 没有标准输入（人工：精度中；§4.0 预算 3）。
- 读 Git 一次只有一个在跑，期间来的请求合并成下一次，不丢（人工：靠 `tests/filetree/gitread.test.mjs` 的逻辑测试；§4.0 预算 4）。
- 解析外部工具的输出前先看一眼真实的样子，写成纯函数、用真实输出做测试数据（人工："先看"是人；E8）。
- 判断"装没装"用将来运行它的那个环境（`hc exec`、探针里的 `exec`），不看自己 shell 的 `command -v`（人工：判断；E9）。
- 往 agent 终端送键或文字之前，先确认它的状态是 `idle` / `done` 并读屏；不替用户回答 agent 自己的对话框；状态未知（`null`）、`blocked` 不发（人工：发送规则的纯函数可测，"先读屏"是人；E7 / §4.10）。
- 脚本用 POSIX sh；按 `window().platform` 分支，不假设某个系统的程序存在（人工：只能在三个系统上实测，shellcheck 尚未接入；CLAUDE-2）。

### 文件操作与安全

- 删除一律进系统回收站，不提供撤销（人工：`trash.js` 之外的删除调用尚未被检查；CLAUDE-5）。
- 新建、重命名、移动这类低风险文件操作支持撤销，默认 Ctrl+Z（macOS Cmd+Z），只在文件树有焦点时生效，不抢终端的键；撤销不扩散到别处（侧边栏整理不做撤销）（人工：语义靠测试，范围是设计；CLAUDE-5 / §2.6）。
- discard 这类会丢用户改动的 Git 操作要确认；`Don’t ask again` 只出现在可找回的动作上，不可逆的没有（人工：哪些操作算"丢改动"是判断；CLAUDE-5 / §2.6）。
- `fs/promises` 只能写 `~/.config/herdr-app` 之内；mod 的状态、备份都放 `data/<mod>/`（人工：路径运行时才知道，`herdr-app check` 会拒绝越界写；R9.3 / R9.4）。
- 没有用户要求不推送；许可证和上游改动记录等发布 mod 时统一处理（人工：时间安排；CLAUDE 仓库约定）。
- 在用户正在用的窗口里不做会打断人的测试：要起终端用 `hc run --bg`；改主题、开对话框之前先说一声（人工：流程；E16）。

### 界面与设计系统（规格先行、预览确认、取数来源）

- 先找 Herdr 自己同类的元素（`~/.config/herdr-app/mods/` 里的 `pane`、`menu`、`confirm`、`tabs`、`spaces`、`files`、`peek`……读源码），按**作用对象和打断程度**分类，再看长相；能复用代码就复用，不能就复用它的尺寸、令牌、出现方式、图标形状；不新造 pattern，上游 mod 的组件不是来源（人工：惯例登记只查字段在不在，"找得对不对"是判断；L14 / L21 / I8）。
- 照 Herdr 的某个元素做东西，列两张表：外观（尺寸、令牌、出现方式）和行为（响应的命令、键、状态），每项写明"怎么做到 / 做不到"；搬布局字段前读它在 `AGENTS.md` 的说明，确认对这种节点生效，并实际触发一次截图（人工：判断；L23）。
- 任何交互先写下至少两个常见软件（VS Code、Windows 资源管理器、Finder、浏览器、Herdr 自己）的做法再设计，继承来的交互也要补；偏离写理由（人工：检查只验证登记了，做法对不对是判断；L8）。
- 每个数值来自公开来源的令牌或类名，从官方源码或页面数据里取，不凭记忆、不自己调；来源没定义的值才推导并写明规则（人工：程序只核对已登记的值；L1 / L2）。
- **规格先行**：一个新界面或改样式，所有部件（行、菜单、对话框、按钮、空状态、悬停 / 选中 / 禁用）的尺寸、令牌、字体、对齐线一次写进 `docs/REQUIREMENTS.md`，不边做边补；对比度用真实底色算，对齐线先算出来（人工：规格是否"全"是判断；L2 / L5）。
- **有去必有回**：每个让用户去到别处、进入另一个状态的动作，同时设计回来的动作，回来的方式覆盖去的方式（鼠标对鼠标、键盘对键盘），并想"到了以后屏幕上是什么"（人工：登记检查只查路径存在，后一半是判断；L6 / L17）。
- 动手前用 `ui-ux-pro-max` 逐条对照规格；不只看当前 mod，还要和同屏的其它 mod（侧边栏、标签栏、状态栏、Herdr 自带按钮、预览列）交叉核对：同一件信息、同一个功能、同一种用语（文字、图标）不出现两次，同一个图标不表示两种意思（人工：图标一义和 tooltip 重复有检查，信息和用语重复没有；用户 2026-11-26）。
- **先给预览，用户确认**：用临时预览 mod（只放进 `~/.config/herdr-app/mods`，用 `herdr-app do mod.open` 打开）在深浅两种主题下截图，截图和规格一起给用户看，确认后才改正式代码；用户不接受半成品和返工（人工：确认只能是人；CLAUDE-6.4）。
- 做完再核对：截图逐像素量关键的线和颜色，对一遍规格；再用 `ui-ux-pro-max` 对照截图和代码；交互（右键、拖拽、悬停手感）列清单请用户试，我只能截图不能点（人工：能力限制；CLAUDE-6.5）。
- 界面装进 Herdr 后、告诉用户之前，用程序确认它真的显示出来了（弹出层跑 `ui-open-check.py <mod>`，版式跑 `ui-shot-check.py`）；截图只用来看样子，不用来判断"有没有出现"（人工：触发靠自觉，尚未接入 `live-sync`；L7）。
- 颜色用 `dim` 只用于刻意变淡、不需要读的东西，要读的次要文字用 `muted`；不画除指示条外的竖线、2px 彩色描边环、整行实心色块；不做彩色标签、渐变、装饰动画（人工：设计取舍；§2.1 / §2.3）。
- 常用动作 1～2 步，危险动作多一步确认；不发明新手势、不靠拖拽创建东西；只是一个 Herdr 命令的动作直接用 Herdr 自带的 `confirm`（人工：设计取舍；§2.1 / §2.6）。
- 后台完成的动作用 `notify` 发短 toast，出错留在原处，不弹额外警告框；轻量常用的输入出现在它作用的面板里，不做居中弹窗，对话框只留给要用户停下来决定的事（人工：弹窗登记尚未自动化，"该不该是弹窗"是判断；L21 / §2.6）。
- 右键菜单只显示对所选全体都成立的动作：不适用的隐藏，暂时不可用的变灰并在 tooltip 写原因；菜单顺序固定（打开 → 新建 → 编辑 → 整理 → 复制 / 定位 → 分隔线 → 危险类）（人工：顺序尚无检查，"对全体成立"是判断；§2.6）。
- 按钮放在它作用的对象旁边；标题行只放作用于容器本身的操作；图标按位置挑，不用形状像窗口操作的图标放在窗口操作旁（人工：放哪个区域是判断；L16）。
- 面板里加功能前，对照同一位置上已做好的面板；后做的跟着先定的；规格里读完需求列出的每个画板；数字按最大值设计（`1,000` 个改动）（人工：判断；L15）。
- 从上游继承的功能逐个问"回答用户什么问题、别处有没有、这台机器上有没有内容"，答不出的列给用户决定去留（人工：判断；L19）。
- 双击只在 Files 里有意思；折叠行双击没有别的意思；读到的树 / 组头不画裸数字（数字要有标签）（人工：设计决定；§2.5 / §2.6）。

### 文案

- 界面文字克制：写任何文字之前先问布局、常识、设计语言是不是已经表达了，是就不写；定下新原则就把矛盾的旧规则一起改（人工：检查只管长句基线，"该不该写这句话"是判断；L10）。
- tooltip 只写元素上看不到的三类：颜色表达的状态写成字、元素上没位置的事实、真的被截断时的全文；三类都没有就不加（人工：只能查"与行内文字完全相同"，三元和数组拦不住；L20 / §2.5）。
- 状态字母、颜色、文字、严重度、单位这类表达体系只有一个定义文件，用到的每个地方都一样，由我直接定，不用问用户（人工：一致性有检查，"该不该成为体系"是判断；L22）。
- 文档、需求、和用户的对话用中文；代码、代码注释、界面文字、提交说明用英文（人工：文档与对话语言没法检查；CLAUDE-4）。

### 键位

- 键位已定：不增不改任何快捷键（`keys.merge*.json`、`keys.json`、`format: "key"` 的设置），除非用户要求（人工：基线检查尚未实现，见"待程序化"；记忆:keys-are-settled）。
- 避开 `ctrl-alt`（Windows 上是 AltGr）、Option+字母（macOS 会打出字符）、单独的 `ctrl-字母`（终端程序在用）；`alt-shift`、`ctrl-shift` 在 Windows 上可能是切换输入法的系统热键，默认值要可配置、在用户机器上实测（人工：实测只能是人；CLAUDE-2）。
- Windows 上 Ctrl+Alt 是 AltGr，但 Backspace、Enter 不打字符，没有冲突；Linux（X11）上 `Ctrl+Alt+Backspace` 历史上是"杀掉图形界面"，要在 Linux 上实测一次（人工：平台事实；§8）。
- 加自带 `keys.json` 的 mod 时合并进用户文件，替换用户已在用的键之前先问（人工："先问"；R5.13）。

### 和用户协作的流程

- 开工前先看别人怎么做，再看接口，最后才动手：查 herdr.dev/mods 和 GitHub 上同类 Herdr mod，读实现（克隆到临时目录，只读，不运行）；再把 `gpui-kit.d.ts` 和 `herdr.d.ts` 搜全（绘图有 `PathBuilder` / `paint_path`，搜漏过）；官方行为拿不准时读官方仓库 `herdr-app` 的 `AGENTS.md` 和 `defaults/mods`，不凭印象下论断，先读、先量再说（人工：程序判断不了"看没看"；CLAUDE-0 / L24）。
- 借鉴思路和技术，不搬运整块功能；别人的 mod 常带着多余的东西（别的 git 操作、多仓库、Rust 辅助程序），范围以用户需求为准；要复制别人的代码片段先问用户（人工：程序看不出代码来源；CLAUDE-0）。
- 写胶水，不自研功能，按顺序找现成的：（A）Herdr 自带命令和 `gpui-component`；（B）纯 JS 的 npm 库打成单文件放进 mod 文件夹；（C）成熟命令行工具，用 `exec` 调用或放进终端 pane。每个功能开工前做小验证（库能打包、`herdr-app check` 通过、能跑通一次）；自己写的逻辑变多时先告诉用户（人工：判断；CLAUDE-1）。
- 只做用户要求的，不加额外功能（比如中键）；代码现状不是规格：代码和 `REQUIREMENTS` 不一致时先当成"代码没做到"，把差距列给用户，不改已确认的决定（人工：判断；L13 / 记忆:no-unrequested-features / code-is-initial-state）。
- 小的 UI 细节和系统内的选择（字母、令牌、缩写）自己决定并把所有地方对齐，只问方向级的问题（人工：判断；记忆:decide-small-details）。
- 用户说颜色不对时，不猜：深浅两套并排画几种候选让用户选（人工：流程；L11 / 记忆:show-color-options）。
- 只支持最近约 5 年的系统，不加只为旧系统存在的选项（如 BOM 开关）；编辑器类功能先盘点各平台能力，向 VS Code 看齐，提问前先想 VS Code 怎么做（人工：产品范围；记忆:no-legacy-compat / editor-vscode-reference）。
- 派给子代理的活，先自己读相关代码；说明里写"代码和描述不符就停下来报告"（人工：流程；E10）。
- 子代理还在改某个 mod 时，不往 live 拷贝它；撤探针从注入前的备份恢复，不从仓库拷（人工：`live-sync.sh` 只管拷之前的检查；E6 / 记忆:live-install-only-finished）。

## 待程序化

下列规则能写成检查，还没实现；**实现之前仍按此执行**，实现后（连同 `check-checks.py` 的造错用例）从本节删除。编号沿用 2026-11-28 清点时的编号：A = oxlint JS 插件的 AST 规则，U = `ui-check.py`，H = 钩子 / 设置，T = node 测试。

- **H1** pre-commit 对暂存里有改动的每个 mod 跑 `herdr-app check`；每次改动后 check 必须通过才能宣布完成（R11.4）。
- **H2** pre-commit 拒绝提交带本机路径（`C:\Users\`、`/c/Users/`、`D:\Repos`）的内容（根目录截图和 `HANDOFF.md` 已由 `.gitignore` 挡住）。
- **H4** 没有用户要求不推送：`permissions.ask` 加 `Bash(git push*)`，再加 `.githooks/pre-push` 要求 `ALLOW_PUSH=1`。
- **H5** 新克隆的仓库自动设置 `core.hooksPath .githooks`（`install.sh` 或 SessionStart 钩子）。
- **H7** 脚本是 POSIX sh：`shellcheck -s sh install.sh sync.sh scripts/*.sh .githooks/*`。
- **H8** `live-sync.sh` 装完自动对有 `openOverlay` 的 mod 跑 `ui-open-check`，对布局改动跑 `ui-shot-check`（L7）。
- **H9（弱）** 提交类型 `fix(ui…)` 时提示暂存里要有本文件"界面判断的意图"的改动。
- **H10** 暂存里 `.oxlintrc.json`、`scripts/ui-check.py`、基线文件有改动，提交说明必须含 `Relaxes-check:` 行（用户同意的记录）。
- **H11** `scripts/preview-close.sh <mod>`：临时预览 mod 的对话框残留要把它放回 `mods/`、等 10 秒、`mod.open` 再 `mod.close`，轮询 `status.overlays` 为空才移走（挪走运行中的 mod 后窗口一直报 `does not exist`，重启才消失，不影响使用）。
- **H12** `live-sync.sh` 要求该 mod 在工作区没有未提交改动，或显式 `--force-dirty`。
- **H3** commit-msg：提交说明只含 ASCII；**U6** 代码注释无中日文。
- **`install.sh --sandbox`**：自己设临时 `HERDR_APP_HOME` 并把 `herdr-app` 从 `PATH` 去掉，取代"试装"的手写配方。
- **`ui-shot-check.py` 等待**：拍两次哈希相同才信，取代"切布局后等 20 秒再拍"。
- **U1** 设计数值字面量：`.p/.px/.py/.gap/.m*` 是 4 的倍数或在令牌集合里；`.text_size` 在字号集合里（现有 12.5 有 7 处）；`.rounded` 在 {4,6,7,8,10}（现有 3 有 7 处、5 有 3 处）；缩进、行高、竖线 x=10 / x=4 必须来自 `tokens.json`。**U1b** `.loop(` 白名单、`.transition(` ≤ 150 ms。
- **U2** `exec` 的程序白名单：`prettier`、`oxfmt`、`biome`、`eslint`、`claude`、`codex`、`gemini` 出现就报。
- **U3** `docs/REQUIREMENTS.md` 里 §4.1 之后每个 `### 4.x` 规格小节必须含 `**边界**`（现有基线：只有 §4.7、§4.10 有）。
- **U4 / U4b / U4c** 键位：`global` / `layout:*` 分区里的 `ctrl-alt-*`、`alt-<字母>`、`ctrl-<单字母>` 报；`design/reserved-keys.json` 列出 Herdr 已占用的键（`alt-up/down`、`alt-1..9`、`alt-h/j/k/l`、`alt-left/right`、`ctrl-1..`、大部分 `ctrl-shift-*`、`ctrl-alt-shift-escape` 无例外）；带 Shift 的标点键（Windows 上按产生的字符命名）报；引用 `awsome-*` 命令的绑定必须在 `mod:<那个 mod>` 分区；`design/keys-baseline.json` 记录全部绑定和 `format: "key"` 的默认值，变化就报；`docs/REQUIREMENTS.md` §8 总表由 JSON 生成或核对。
- **U5** 设置结构：`mod.json.settings` 每个键必须在 schema 里有定义且反之；`limits` 和 `default` 并列，`default` 里不得有 `limits`；`format: "key"` 的属性必须有 `x-action`，默认值像 `ctrl-…` 的必须有 `format: "key"`；`limits.files <= 200`。
- **U7（弱）** 把全部 mod 的菜单 label / tooltip / `PaneButton` 标签收成表，同一个文案出现在两个 mod 的不同动作里就列出来人工看。
- **U9** mod 之间不互相引用：相对 import 出了本 mod 文件夹就报；`mods/awsome-<other>/` 的字符串引用只放行 `awsome-icons`。
- **U10** 每个 `mod.json` 的 `place` 必须是 `none`（白名单：有意自动停靠的，现在只有 `awsome-changes` 是 `right`；否则 Herdr 会自动加进当前布局造成重复面板）；`live-sync` 装完核对 live 的 `layouts/awsome.json` 和 `layouts/.state/awsome.json` 里的块都对应 `mods/`、没有 `*-preview` / `probe-` 名字（新的 mod 文件夹第一次被看到时会被塞进布局成一个关不掉的块，临时 mod 用完要先备份这两个文件再删块）。
- **U11** 布局引用的 mod 名都存在于 `mods/`；共享键前缀是已有 mod 名；`mods/` 里的文件夹名不与官方 21 个 mod 同名。
- **U20** `openOverlay` 的 `kind: "dialog"` 只许出现在登记的文件里（confirm、保存冲突、worktree……）。
- **U22** `.oxlintrc.json` 里值为 `off` / `warn` 的规则，上一行必须有原因注释；任何 `warn` 报。
- **U24** 菜单项 `label` 以 `…` 结尾 ⇔ 动作是 `openOverlay` / 输入 / 确认。**U25** 菜单 `label` 里的 `Reveal in` / `Show in` / `Open in` 必须是约定字符串（`Reveal in File Explorer` / `Reveal in Finder` / `Open in file manager`、`Recycle Bin` / `Trash`）。**U27** 界面字符串里的 ASCII `...` 报，要求 `…`。tooltip 参数是函数或元素报；tooltip 里手写 `(Ctrl+` 而没经 `keyCaption()` 报。
- **U26 / T11** 右键菜单条目顺序：`danger: true` 的条目必须在最后一个分隔线之后；`disabled` 的条目必须带原因。
- **A2** `herdr/no-render-side-effects`：`render` 调用链（含一层 `this.method()`）里发起 `exec` / `fetch` / 文件读写 / `setShared` / `run`；无条件的 `setWindowTitle` 报（R2.5 / R2.11）。
- **A3** `herdr/window-null`：`window()` 的结果不加 `?.` 就用（R3.6，`herdr-app check` 时为 null）。
- **A4** `herdr/theme-token-exists`：`theme()` 成员名必须在 `design/theme-keys.json`（含 `accent_foreground`、`solid_foreground`、`selection`）里；颜色参数必须是主题名或 `#rrggbb[aa]`（R8.2 / R8.4）。
- **A5** `herdr/timer-shape`：回调里调用 `spaces()`、`agents()`、`terminals()`、`panes()`、`focused()`、`layout()` 之一却没有 `exec` / `fetch` / 读文件 / `watchFolder` 的 `cx.timer.every` 报；间隔 < 100 ms 报；回调体只有一个 `.notify()` 报（登记的"更新时间标签"除外）；间隔 < 1000 ms 必须登记在 `design/timers.json`；回调有 `exec` / `fs` / `fetch` 而没有 `window()` 引用报。
- **A6** `herdr/exec-options`：`exec` 必须带 `cwd` 和 `timeout`（经 `git()` / `sh()` 包装的检查包装函数本体）；`for … of` / `.map` 里直接 `await exec(` 报；`exec("powershell"…)` 报（白名单除外）。
- **A7** `herdr/localstorage-try`：解析 `localStorage` 里 JSON 的 `getItem` 必须在 `try` 里（R9.2）。
- **A9** `herdr/trash-only-delete`：`fs/promises` 的 `rm` / `rmdir` / `unlink`，或 `exec` 的 `rm` / `del` / `Remove-Item`，只许出现在 `trash.js`（mod 自己的草稿和临时文件用 `// herdr-allow`）。
- **A10** `exec` 的第一个参数是平台专有程序（`powershell`、`cmd`、`explorer`、`open`、`xdg-open`、`osascript`、`wsl`）时，所在函数里必须出现 `platform`。
- **A12** `git` 的 `restore`、`checkout --`、`clean`、`reset --hard` 所在函数，只许被 confirm 的回调调用；**A25** `confirm(…)` 带 `dontAsk: true` 且同函数里有这些命令或 `rm` 报。
- **A15** `herdr/no-toplevel-effects`：模块顶层对 `exec`、`watchFolder`、`localStorage`、`fetch`、`setShared`、`cx.*` 的调用，`let` / `var`、可变初始化的 `const`、顶层 `await` 报；oxlint 内置 `no-restricted-globals: ["globalThis"]`（R1.2 / R1.3 / R1.4）。
- **A16** `herdr/run-command-known`：`run("<name>", …)` 的命令名、参数名、必需参数必须在 `design/herdr-commands.json`（`herdr-app commands` 的快照）里；目标 ID（`id` / `pane` / `space` / `terminal`）不能是数字字面量（R5.1～R5.4）。
- **A17** `close(cx)` 里不在 `cx.spawn` 里的 `await` 报（R1.9，清理只有 250 毫秒）。
- **A18** `cx.spawn` 回调体里没有任何 `.notify()` 报（R2.3，纯写文件的用 `// herdr-allow`）。
- **A22** `setShared` 出现在 `on_mouse_move`、`on_scroll`、`cx.timer.every` 回调里报（tabs 拖拽、viewer 光标的已知问题进基线）。
- **oxlint 内置** `no-restricted-properties: [{ object: "process", property: "run" }]`，`no-restricted-imports` 只许 `path`、`fs/promises`、`crypto`、`os`（R12.1 / R12.4）。
- **T1～T16** 纯函数测试：新建 / 重命名 / 移动的撤销（T2）；discard 无确认标志就拒绝（T3）；发送规则非 `idle` / `done` 一律拒绝（T4）；摘要收缩函数在 280 宽、`1,632 D`、`−129,165` 下不超宽（T5）；`setShared` 调用次数（T6）；每个 `*-parse.js` 有配对测试（T7）；`git-status.js` 表驱动（T8）；agent 状态映射（T9）；选择语义 filetree 与 sidebar 一致（T10）；`confirmTitle()`（T12）；路径归一化含 `\\?\C:\…`（T16）。**T13** `scripts/unplug-test.sh <mod>`：拿掉任一 mod，其余逐个 `herdr-app check` 且 `status.errors` 为空（进 `live-sync.sh --full`）。
- **tsc 小撮错误码**（TS2551、TS2769、TS2345）做"基线只许减少"的检查；全量 `tsc` 噪声太大（试跑 `awsome-tabs` 413 个）。

## Herdr API 参考

事实，不是规则。出处：官方仓库 https://github.com/herdrdev/herdr-app ，提取自提交 `1180a5c`；路径相对 `herdr-app/`：`defaults/AGENTS.md`（下称 AGENTS）、`defaults/herdr.d.ts`、`src/mods.rs`、`defaults/mods/<mod>/`。每个 mod 还有 Herdr 生成的 `gpui-kit.d.ts`、`jsconfig.json`；**类型文件是 API 的准绳**（AGENTS:49）。拿不准就读出处，不凭猜测。

**能做什么、不能做什么**
- 不能：HTML、CSS、web view、Node API、`setTimeout`；在自己的块之外画东西（只能用浮层和对话框）；改终端怎么画文字；读或改别的 mod 的代码，也不能 import 别的 mod 的文件（共享代码是逐字节相同的拷贝，`SHARED`；图标包 `awsome-icons` 只能按路径读）。所以 React、shadcn 之类不能用（AGENTS:39-40）。
- 能画：`PathBuilder` + `paint_path`（直线、贝塞尔、圆弧、虚线）；阴影、圆角、透明度、`transition`（弹簧动画）、`loop`；没有渐变。文字动画 `.frames([...], ms)`，旋转 `svg(...).spin(ms)`。
- 自带组件（`gpui-base` / `gpui-component`）：Button、Switch、Tabs、Table、Popover、Select、Input、Textarea、Slider、Accordion、虚拟列表、`ScrollHandle`、滚动条、`Editor`（`EditorState.selected_range()` 是 UTF-16 偏移；没有选区变化事件）、`TextView`（Markdown，有 `on_selection_change`）。
- 运行时模块：`path`、`fs/promises`（读主目录，只写 `~/.config/herdr-app`）、`fetch`、`crypto`、`os`；mod 是受信任的代码，命令和网络不受限；`exec` 在用户真实环境运行（不用 `process.run`），没有标准输入，`timeout` 默认 30 000 ms、上限 600 000 ms，`on: space.machine` 在那台机器上运行。
- 颜色用 `theme()` 的语义令牌，不写死色值：`background`、`canvas`、`chrome`、`surface`、`popover`、`raised`、`hover`、`selected`、`border`、`input`、`foreground`、`muted`、`dim`、`accent`、`accent_foreground`、`solid`、`solid_foreground`、`selection`、`working`、`blocked`、`done`、`idle`、`unknown`、`ansi0..15`（AGENTS:1203，`herdr.d.ts:341-345`）。颜色是主题名或 `#rrggbb[aa]`；在浅深两用的布局里用主题名。文字大小自己定，单位 px，随缩放变化；尺寸按缩放 1 设计；`settings().dark` 读外观。
- Herdr 已占用的键：`alt-up/down`（agent 切换）、`alt-1..9`、`alt-h/j/k/l`、`alt-left/right`、`ctrl-1..`、大部分 `ctrl-shift-*`；`ctrl-alt-shift-escape` 是紧急重置，任何东西都不能占。

**生命周期与渲染**
- 视图是 `main.js`，默认导出继承 `View` 的类；`init(props, cx)` 每个副本运行一次，`render(cx)` 在 `cx.notify()` 之后和 Herdr 实时数据（space、agent、终端、焦点、主题、共享状态）变化时再次运行（AGENTS:1063-1064）。
- 模块代码每个源码版本只运行一次、被所有副本共享（AGENTS:1067）；每个副本有自己的实例和任务（AGENTS:1069）；不用顶层 `await`；`cx` 属于启动任务的副本，`cx.notify()` 只重绘它（AGENTS:1300）。
- 可选 `async close(cx)`：窗格、标签、槽位、浮层关闭和应用退出时调用一次，隐藏的副本不调用，清理最多 250 ms（AGENTS:1080-1085）。**自定义方法不要叫 `close`**（本仓库改名 `dismiss`）。
- 保存文件原地重新加载，旧任务和定时器停止；`herdr-app check` 时 `init()` 真的运行、`window()` 为 null，启动辅助功能或写文件前用 `if (checking()) return;` 守住（AGENTS:1021、1104）。
- 实时数据通过函数读取：`spaces()`、`agents()`、`terminals()`、`panes()`、`focused()`、`layout()`、`theme()`、`settings()`、`window()`。根元素 `.id("root").on_size_change(...)` 读尺寸；滚动位置读 `offset()` 等，首帧前都是 0；`setWindowTitle` 只在标题变化处调用。
- 重绘会重绘整个窗口，所以只为动画而 `cx.notify()` 的定时器耗电（AGENTS:1092）；窗口隐藏时定时器仍运行（AGENTS:1100-1101）；窗口检查字段文档写 `window()?.visible`（`herdr.d.ts:308`），官方 `files` / `changes` 实际用 `window()?.active`（`defaults/mods/files/main.js:94`）。
- 官方 mod 里全部的 `cx.timer.every`：`agents` 30 s（只 notify 更新"几分钟前"）；`changes` / `files` 500 ms（`refreshIfDue` 到期闸门）；`machine-add` 3 s（只在有待处理的机器时）；`spaces` 15 s（机器列表）+ 250 ms（`checkNew`）；`win98` 的时钟和游戏；`win98/sol.js:113` 的 33 ms 是官方唯一用短定时器做动画的地方，与"原生做动画"矛盾。官方 `changes` 用 `globalThis[Symbol.for(…)]` 做跨副本缓存，与"顶层不碰 `globalThis`"矛盾，本仓库不照抄。
- 官方 mod：`defaults/mods/` 下 21 个（`agents`、`changes`、`confirm`、`files`、`help`、`machine-add`、`menu`、`new-menu`、`pane`、`peek`、`picker`、`prompt`、`spaces`、`tabs`、`terminals-bar`、`terminals-pane`、`toast`、`win98`、`workspace-chrome`、`workspace-status`、`worktree`），各一个 `main.js` + `mod.json`，31～573 行（`spaces` 最大）。
- 虚拟列表（`v_virtual_list` / `h_virtual_list`）需要容器给出确定的高度，只有 `flex_1()` 链什么都不画（AGENTS:1133）；**行里不能注册事件处理**（`on_click`、`on_hover` 等）：一注册就抛错、整个列表一行都不画、`status.errors` 为空；行的点击用列表的 `on_item_click(key, cx)`、右键用 `on_item_secondary_click`，`hover` 样式和 `tooltip` 可以用；一行里"几个能分别点击的部分"目前做不到（`gpui-kit.d.ts` 的 `on_item_click` 注释）。
- 可拖动区域内的控件要阻止按下事件（`stop_propagation`），否则会拖动（AGENTS:270）。

**文件、监听、存储**
- `watchFolder(dir)`：本地专用；在 `dir` 下有变化时以变化的路径 resolve，一次性，要在循环里再次 await；返回的 promise 有 `cancel()`（取消时以 `[]` resolve）；最多 64 个待处理监听，空闲的可能被回收；Linux 上 Git 忽略的目录被跳过、超过 4096 个未忽略目录的树拒绝监听；关闭副本取消其待处理调用（AGENTS:1256-1268）。
- 图片和 SVG 从 `~/.config/herdr-app` 引用：`image("mods/<name>/logo.svg")` 全彩，`svg("mods/<name>/icon.svg")` 用文字色着色；在 `mods/` 下保存资源会更新所有显示它的 mod（AGENTS:956）。
- `localStorage` 内置，按 mod 和 props 分开，重启保留（同 props 的视图共享，链接处理器 props 为 null 也共享）；mod 状态保存在 `~/.config/herdr-app`（`shared.json`、`data/`）。
- `shared(key)` / `setShared(key, value)`：所有 mod 可读，**设置它会重绘所有 mod**（AGENTS:1277，`src/mods.rs:488`）；后台原子保存、最新生效；`shared.json` 无效时保留为 `.corrupt-<time>` 再从空开始；键按 mod 或功能分命名空间（`space.colors`、`workspace.panels`）。agent 导航顺序用 `setAgentOrder` 发布（Herdr 保留到下次调用或重启）。

**命令、按键、浮层**
- 所有改动通过命令：`run(name, args)`，按键、菜单和 mod 用同一份列表；传入所有必需参数，命令从不弹对话框；未知参数名是错误，不回退到当前目标；目标 ID（`id`、`pane`、`space`、`terminal`）必须是字符串（AGENTS:590-595、732）。
- `<mod>.<command>` 只送到显示中的副本，用 `nextCommand()` 监听；mod 命令的 palette 条目需要显示中的副本监听；`mod.json` 的 `"focusable": true` 让 `pane.go` 把键盘交给显示中的副本（AGENTS:925-953）。
- 键盘焦点：`this.h = cx.focus_handle()`，`.track_focus(this.h).on_key_down(...)`，`this.h.focus()`；文本框 `focus()` 取得键盘、`blur()` 交还。普通 ctrl+字母传给程序，除非绑定；mod 的键绑定放在 `keys.json` 的 `mod:<name>` 段，更具体的段优先；终端菜单整个替换，不合并条目。
- `openOverlay({ mod, props, kind, width, height, at, frame })` 返回 id，新副本从 `props().overlay` 读；用 `closeOverlay(id)` 关自己；Esc 关闭最上层对话框或弹出层，mod 不需要做；`frame: "none"` 去掉 Herdr 的边框、圆角、阴影；`kind: "window"` 一直打开直到关闭，位于布局之上、对话框之下；`placement()` 只在副本浮动时不为 null。
- `notify({ title, body, level, icon, timeout, action: { name, args } })` 发通知，布局里的 toast mod 绘制；`setBadge(text)` 只在 macOS 设置 Dock 角标。
- 链接处理器：`mod.json` 声明 `link_handlers`，`link.js` 导出 `handleLink(click)`，返回 `"handled"` / `"pass"`，30 秒内回答；`click.link` 是 `{kind:"file", raw, path|null, line?, column?}`（`:行`、`:行:列`、`:5-12`、`#L5-L12` 都识别），纯文件名和反斜杠路径不会交给 mod；处理函数里没有界面（AGENTS:974-1003，`herdr.d.ts:462-483`）。
- `hc([...])` 运行 `hc`：`hc send <t> <text>` 粘贴文本再按 Enter（等用户没写完的草稿，最多 60 s；`--if idle|working`、`--force`、`--json`）；`hc keys <t> enter|esc|…` 按键；`hc read <t>` 读屏；`hc put` 把文件放到终端旁；`terminal.paste` 粘贴剪贴板到当前聚焦终端；`agents()` 每项有 `address`、`status`（idle / working / blocked / done）、`app`。启动中的 agent 可能丢掉消息。
- `tab.new` 有 `mod` 和 `props` 参数；agent 在自己的 shell 里可运行 `herdr-app do <command>`。

**mod 文件夹**
- 结构：`main.js`、可选 `link.js`、`mod.json`，更多模块和图标通过 `./ui.js` 或 `mods/<name>/...` 引用（AGENTS:919）。`place` 取 `right` / `left` / `top` / `bottom` / `none`，作为布局一部分的 mod 用 `none`；`place` 非 `none`，或新的 mod 文件夹第一次被 Herdr 看到，会被自动塞进当前布局成一个块（AGENTS:921、940）。
- 坏的保存会让旧版本继续运行，并显示在 `herdr-app status` 的 `errors`（AGENTS:945）。示例 mod 在 `defaults/mods/`，外观和 API 在 `gpui-kit.d.ts` 和 `herdr.d.ts`。

## 界面判断的意图

改界面前先读本表；检查失败时输出里的编号指向这里。每行：用户要什么，我怎么认出自己犯了这个错。教训 L 编号保留，只写意图和思路上的错。

| | 用户的意图 | 我反复犯的思路错 |
|---|---|---|
| **I1 有出处** | 每个数值、颜色、做法都来自公开的设计系统或常见软件，经得起"为什么" | 凭感觉、凭记忆、凭"技术上最省事"决定，事后找理由 |
| **I2 先整体，后局部** | 一个界面整体设计：所有部件、状态、对齐线一次想清楚 | 一个部件一个状态地往上加，各自定尺寸，拼起来才发现不协调 |
| **I3 克制** | 每个元素都要有存在的理由：文字、线、颜色、留白、线索越少越好 | 觉得"多说一点更清楚"，或让空间自己空着 |
| **I4 符合常识** | 用户不用学：交互和常见软件一样，去了能回来 | 只设计"前进"；从上游或技术实现出发 |
| **I5 一处定义，处处一致** | 同一件事只有一个来源；新原则定下，旧的地方都跟着改 | 只改眼前这一处，忘了别处的副本和旧规则 |
| **I6 做完 = 真的验证过** | 说"好了"时，它真的在真实环境里出现、尺寸对、行为变了 | 把"能加载、检查通过"当完成；靠自己看截图判断 |
| **I7 已定的决定就是规格** | 定下的做法不会因为代码长得不一样而悄悄改掉 | 把代码现状当要求；和文档不一致时改了文档而不是先问 |
| **I8 像 Herdr 自带的** | 新功能看上去、用起来都像 Herdr 本来就有；不出现新 pattern | 顺手用眼前的东西（上游组件、网页做法）或自己设计，没先问"Herdr 里同类的长什么样" |
| **I9 控件挨着它作用的对象** | 按钮放在它所操作的东西的区域；标题行只放作用于容器本身的操作 | 哪里有空位放哪里，按"工具都放标题栏"的习惯放 |
| **I10 动作的结果完整、只出现一次，内容拿得走** | 做完动作看到的就是要的结果：旧状态不挡着，同一样东西不出现两份；读到的内容能选中复制，列表看得出到底 | 只实现动作本身，没从用户眼睛走一遍"做完屏幕上是什么" |
| **I11 一个功能只有一个主人，mod 边界清楚** | 功能归"它作用的数据"的 mod；mod 只消费外部工具和别的 mod 的成果；单独装也能用；一起跑也流畅 | 按功能名字或"哪里顺手"放；让一个 mod 靠另一个的运行时数据；各自轮询没算合起来的开销 |
| **I12 容器定对齐，复用组件不越权** | 按钮、标签在任何工具栏与容器里都保持垂直/水平居中与对称留白 | 复用控件自身写死 `.self_start()`，覆盖父级 `items_center()` 导致贴顶偏位 |
| **I13 四类边界分离，对象原地闭环** | 行动、设计/界面、模块、代码四类边界各自清晰；用户已打开或选中的对象（stash、commit、diff、报错），下一步高频动作原地 1 次点击可达，不折返重选 | 把“代码能复用”当成“行动语义相同”，借用容器时丢掉原对象的语义、特例数据与上下文操作，逼用户退出去再从菜单重找同一个对象 |

**I1**
- L1 颜色凭感觉调：觉得"调一下就好"，先动手再找依据；浅色主题自己调深被说"刺眼"，做了三遍。视觉数值动手前先定来源。
- L2 数值凭记忆写、规格边做边补：以为记得官方数值（指示条说成 2px，实际 4px）。不接受返工，预览就是最终的样子。
- L3 对比度用错了底色：在假设的底色上手算，只算最常见的一种状态；漏了 hover / selected 叠加后的颜色。任何主题、任何状态下文字都要看得清。

**I2**
- L5 对齐靠肉眼：每个区块各自排版，没把整个窗口当成有网格的版面。看不见的对齐线尽可能多地对齐。
- L11 结构没整体设计，线索层层叠加：一个状态一个状态加线索，没先问这个结构要回答哪几个问题（在不在组里、哪个组、多大）；把临时状态（拖拽）和常态画在一起。先写问题，每个问题一种线索；拿不准把两三个常见做法并排画出来给用户选。
- L12 弹层各部分各自定尺寸、留下成片空白：把新组件当独立小设计，间距自己挑；没问每个元素是否必要。弹层是同一家族（菜单、确认框、选择器），共用内边距、格子、选中样式。
- L15 在面板里加功能只看要加的那块，没对照同一位置已做好的面板：把上游继承的标题栏、带框标签当既定背景往上叠，把纠正过的错一次带回来。同位置的面板是一家人，标题栏一样高、按钮一样大、文字同一条竖线，切换时什么都不跳；数字会变大，按最长的情况设计。
- L22 一行信息只按默认宽度设计：规格只在默认宽度和普通数据下算过；出问题先找"怎么不溢出"（截断、换行），没先问"窄时怎样更紧凑地表达"。面板拖到最小宽度、数据最多时界面也完整。

**I3**
- L10 新原则只用在眼前、旧规则没回头检查：觉得多写一句提示更友好；执行旧规则时没拿新原则对照。界面文字克制，布局和常识已表达的不再用文字说。
- L20 悬停提示重复行上已有的内容（和 L10 同一个错）：把 tooltip 当"这一行的完整描述"，没和行上内容逐项对比；以为 tooltip 不算"文字"。悬停是用户主动多要一点信息，必须是行上没有的，否则不出现。

**I4**
- L6 操作路径只有去没有回（犯了三次）：只设计"前进"，没把路径当成可往返的图。用户走到哪里都不会迷路，随时能用同样的方式回来。
- L8 交互不是按常识设计：从"技术上最省事的控件"或"上游已有的写法"出发，继承来的交互当定稿。用户凭在其他软件的习惯就会用。

**I5**
- L4 规则写在文档里但没人核对：以为写进文档、自己记着就够了。机器能判断的规则，写文档的同时写成检查（现在是本文件的原则）。
- L9 改了一处设置，另一处同样的值把它盖掉：没想到同一个值有两个来源，改完没验证行为真的变了。改任何值之前先找出它所有的来源。

**I6**
- L7 没确认真的显示出来就说"做好了"：把"代码能加载、检查通过"当完成，靠看截图判断有没有出现。用户拿到的东西要能用，不需要替我测试。
- L23 照抄了 Herdr 元素的外观字段，没验证它对这种节点生效；只抄了长相没抄行为：把 `main` 的 `focus` 边框字段写到 `preview` 块上，没读说明（只对 pane 生效）、没真的聚焦一次截图。"像 Herdr 的 pane"指用起来也一样：聚焦看得出、能放大、能用 pane 的键进出。

**I7**
- L13 把现有代码当成规格，改掉了已定的设计：读到代码里单击也开 tab，就宣布文档那条作废，还顺着现状补机制。要偏离先说"和说好的不一样，你看怎么办"。问用户前先查 REQUIREMENTS 对应小节开头列的画板。
- L19 从上游继承的功能没问过它为什么在这里、真能用吗：继承来的当做好的背景，只改样子，没查它在这台机器上有没有内容、和别的功能是否重复。留在界面上的每样东西都有用、能用。

**I8**
- L14 新功能的界面没先对照 Herdr 自己的同类元素：顺手用了上游 viewer 现成的文字按钮，没问"Herdr 里最像它的是什么"（预览列最像 pane，pane 头部是图标按钮）。能复用 Herdr 就复用，**不能有新的 pattern**。
- L21（也属 I9）轻量常用的输入做成了居中弹窗：按"长得像什么"找同类（有输入框就当 `prompt`），没问"这个动作作用于谁、多频繁、要不要用户停下来决定"。弹窗留给要停下来决定的事（确认、保存冲突）；面板里随手做的放在那个面板里。

**I9**
- L16 按钮放在有空位的地方，而不是作用对象旁边：分组标题行右端有空位就把"这块的操作"都放进去；挑图标只看它自己，`copy`（两个叠框）放在 × 旁边成了"最大化 / 还原"。放每个按钮前写下"它作用于哪个对象"。
- L25 往一组按钮末尾追加控件，没看整排的最终顺序：后来加的放大、关闭插在已有的 `Open in` 菜单前面，关闭就不在最右上角了。关闭永远在右上角最后一个；作用在文件上的操作挨着文件名。加按钮时按最终屏幕顺序从左到右读一遍。

**I10**
- L17 只实现动作本身，没看做完后屏幕上是什么：把每个状态（收起、预览列、tab）当独立开关。被要求看的东西要可见（收起的要展开）；把东西挪到别处，原处要让出来。
- L18 读到的内容拿不走，列表看不出到底：为画改动行标记自己画了每一行，就选不中了；列表留白只算了行间，没算最后一行和边缘。会滚动的列表末尾留 `panel.end`。

**I11**
- L24 功能没先问"谁是主人"：按"这个功能叫什么"放，不是按"作用在谁的数据上"（filetree、changes、viewer 各读一份 Git）；讨论方案时凭印象下结论而没查 Herdr 文档、没量；只在单个 mod 里想，没算合起来的开销。新功能开工前查 §4.0 的"谁拥有什么"，涉及 Herdr 行为的论断先读文档、读自带 mod、量，每个新定时器和 `setShared` 对一遍性能预算。

**I13**
- L26 代码边界污染行动与界面边界：`View stash…` 因 stash 底层是 commit 就直接复用 `readCommitFiles`/`openCommit`，既漏掉 `^3` 未跟踪文件，又因借用只读提交详情容器而丢失 `Pop`/`Apply`/`Drop` 原地操作，逼用户退回二级菜单重选同一条 stash。复用底层能力前必须先分离行动、设计/界面、模块、代码四类边界：保留原对象的全部数据语义与原地 1 次点击可达的下一步动作。
