# 基线：按 Herdr 官方标准审计全部 mod（2026-11-28）

用户 2026-11-28："所有 mod 先根据官方的 mod 标准和 best practice 做一次 refactor，保证 performance、code style、code structure、code pattern 都符合官方标准，在保证代码质量和 performance 的前提下建立 baseline，然后再继续后面的开发。"

标准：`docs/MOD-STANDARDS.md`（从官方仓库 `herdr-app` 的 `defaults/AGENTS.md` 和官方 mod 整理，108 条，每条带出处）加上本仓库自己的规矩（`docs/REQUIREMENTS.md` §4.0：边界、mod 之间的规矩、多 mod 性能预算）。每个 mod 的逐条结果和证据（`文件:行`）在 `docs/audit/<mod>.md`。这份文件是汇总、优先级和执行计划；做完一项就在"进度"里勾掉。

## 1. 起点的数字

| mod | JS 文件 | 行数 | 最大的文件 | `timer.every` | `setShared` | `exec` | 官方规则 FAIL |
|---|---|---|---|---|---|---|---|
| awsome-viewer | 31 | 6052 | views/viewer.js 1545 | 4 | 34 | 34 | 19 |
| awsome-changes | 17 | 5263 | views/sidebar.js 1241 | 2 | 16 | 15 | 13 |
| awsome-sidebar | 14 | 3438 | views/spaces.js 1316 | 3 | 11 | 8 | 12 |
| awsome-filetree | 16 | 2331 | main.js 1144 | 2 | 10 | 23 | 10 |
| awsome-config | 3 | 1470 | main.js 1110 | 1 | 0 | 4 | 10 |
| awsome-tabs | 12 | 1463 | views/tab-bar.js 345 | 1 | 10 | 3 | 8 |
| awsome-menu | 5 | 766 | main.js 387 | 0 | 13 | 10 | 3 |
| awsome-statusline | 2 | 307 | menu.js 165 | 0 | 1 | 0 | 1 |
| awsome-icons | 2 | 137 | file-icons.js 81 | 0 | 0 | 1 | 3 |

对照：官方 mod 每个只有一个 `main.js`，31–573 行（`spaces` 最大）。官方用 `timer.every` 的只有 `files`、`changes`（500 毫秒的"到期闸门"）、`spaces`（250 毫秒 `checkNew` 和 15 秒机器列表）、`agents`（30 秒更新"几分钟前"）和几个时钟。

实测（2026-11-27，空闲约 3 分钟，见 §4.0 的定时器审计）：所有轮询合计约 5 毫秒/秒（主线程 0.5%），单次回调最长 1.5 毫秒。所以问题不在"定时器多"，而在下面这些"空转"和"全员重绘"。

自动检查的起点：`ui-check` 16 项全过；`scripts/lint.sh`（no-undef）全过；`node --test tests/` 21 个全过（只覆盖 filetree）。

## 2. 审计里核实过、不采纳的结论

- "没有任何 mod 往状态栏登记项"（statusline 的审计）：**错**。viewer 在 `views/viewer.js:325` 登记光标、缩进等项。
- "awsome-config 往 `keys.json` 写了 79 个捕获键，包括 `ctrl-s`、`ctrl-v`"：**属实但不是问题**。它们全在 `mod:awsome-config` 分区，只在设置对话框有焦点时生效，用来录快捷键，不抢别处的键。是否改成"只在对话框打开时写"是另一回事（P3）。
- 已核实为真的：viewer 的 "Open in" 编辑器列表**永远是空的**。`findEditors` 只在 viewer 自带的文件树（布局里不再用）里调用，live 的共享状态里没有 `awsome-viewer.editors`。

## 3. 跨 mod 的共性问题

| # | 问题 | 涉及 | 官方 / 本仓库规则 |
|---|---|---|---|
| T1 | 用定时器**跟随 Herdr 的实时数据**（焦点、窗格、space、布局、共享状态），而官方是在 `render` 里读、变了 Herdr 会自己重渲染。官方 `changes` 就在 `render` 里检查位置（`changes/main.js:296-298`） | changes `follow` 300 ms、tabs 300 ms、viewer `syncViewer` 300 ms、sidebar `checkNew` 里我们加的步骤 | R2.2、R10.1 |
| T2 | 外部数据的轮询**窗口不活跃时不暂停**；官方 `files`、`changes` 用 `window()?.active` 闸住、回来时补一次 | 全部有轮询的 mod | R3.5、R3.8 |
| T3 | 定时器**不管有没有变化都干活**：viewer 每 2 秒把整个文件读一遍并重绘；filetree 本地根每 10 秒读一次 Git；changes 每 10 秒完整刷新；config 每 3 秒起 PowerShell。官方用"到期闸门"（`refreshIfDue`：监视器标脏、到期、补读才动） | viewer、filetree、changes、config | R3.2、R10.2、预算 1 |
| T4 | **高频写共享状态**（每次都让所有 mod 重绘）：tabs 拖拽每移动一次写一次；viewer 光标每动一次写一次状态栏项；menu 每次打开写一次 | tabs、viewer、menu | 预算 2 |
| T5 | **用定时器做动画**：changes 的转圈 900 ms；viewer 的着色 16 ms 一环 | changes、viewer | R3.3、R3.4 |
| T6 | **渲染里做有副作用的事**：sidebar 在渲染里 `space.move`、写 `localStorage`；filetree 在渲染里 `savePrefs`；tabs 在尺寸回调里 `layout.resize`；menu 在渲染里写共享状态 | sidebar、filetree、tabs、menu | R2.5、R2.1 |
| T7 | **一个键多个写入者**：menu 写 sidebar 和 statusline 的键；filetree 写 viewer 的键；viewer 写 changes 的键 | menu、filetree、viewer | §4.0 规矩 2 |
| T8 | `init` 没有 `checking()` 保护（`herdr-app check` 时会真的起进程、写文件） | 全部 | R1.13 |
| T9 | 自定义的 `close()` 和 Herdr 的清理钩子 `close(cx)` 同名 | config、menu；viewer 的 `close` 没用 `cx` 还 await | R1.8、R1.9 |
| T10 | 模块顶层放了按副本区分的状态 | file-icons.js 的 `table`（3 个 mod 的共享拷贝）、viewer `main.js:57-59` | R1.2、R1.5 |
| T11 | **死代码**：viewer 自带的文件树、菜单等约 1300 行，在我们的布局里从不运行（filetree 才是主人），还因此弄丢了 "Open in" 列表 | viewer | §4.0、R11.6 |
| T12 | 窗口像素和设计像素混用（缩放不是 1 时算错） | statusline、tabs、filetree | R2.9 |
| T13 | `exec` 没给 `timeout` / `cwd` | 多数 mod | R10.4 |
| T14 | 重复代码：165 行的 `menu.js` 拷贝在有的 mod 里只为用一个 `keyFor`；`platformOf`、`psQuote` 各写多份 | 多数 mod | §4.0 规矩 4 |

## 4. 执行计划（先性能和流畅，再正确性，再结构；一次一个 mod，每项都量、都测）

**P1 去掉空转（用户看得到的流畅度，改动小）**
1. viewer：2 秒读文件先比大小和修改时间，没变不读、不重绘（T3）。
2. 各 mod 的外部数据轮询加"到期闸门 + 窗口不活跃暂停 + 回来补读"，照官方 `refreshIfDue`（T2、T3）：filetree、changes、viewer、config。
3. 停掉高频共享写：tabs 拖拽、viewer 光标、menu 打开（T4）。
4. 动画改原生：changes 转圈用 `.spin()`；viewer 着色不再 16 毫秒一环（T5）。

**P2 改成渲染驱动（不再拿定时器跟随 Herdr 的数据）**
5. changes `follow`（照官方 `changes` 的 render 写法）→ 6. sidebar `checkNew` 里我们加的步骤 → 7. tabs → 8. viewer `syncViewer`（T1）。

**P3 正确性**
9. 渲染里的副作用移到渲染之后（T6）；10. `checking()`（T8）；11. `close` 改名和 `close(cx)`（T9）；12. 缩放像素（T12）；13. `exec` 超时（T13）；14. viewer 的 "Open in" 列表修好（T11 的连带 bug）。

**P4 结构**
15. 删 viewer 的死代码（T11）；16. 一个键一个写入者（T7）；17. 模块顶层状态（T10）；18. 去重（T14）；19. 拆超大文件（viewer.js、sidebar.js、spaces.js、config main.js）。

每一项做完：`herdr-app check`、`ui-check`、lint、测试全过；在 live 里量改动前后（定时器和渲染的计时、Git 进程数）；能程序化的规则加进 `ui-check` 或 lint，防止回退。

## 5. 需要用户决定的

- **D1 暂停用 `visible` 还是 `active`**（**已定，2026-11-28：`active`，照官方 `files` / `changes`；窗口重新激活时立刻补读一次**）：官方类型声明和指南写 `window()?.visible`（窗口隐藏、最小化才暂停）；官方 `files`、`changes` 实际用 `window()?.active`（切到别的应用就暂停，回来补读一次）。`active` 更省，回来时补读也是即时的。
- **D2 awsome-menu 的样子和官方菜单不一致**（字号 13 / 行高 28 / 图标 16 / 圆角 6，官方和 §2.6 是 12.8 / 31 / 14 / 7）。**定（2026-11-28）：改成 Herdr 菜单的值**。紧凑版是 11-25 定的，早于 L14"先对照 Herdr 自己的同类元素"（11-26）；规格自己也前后不一（§2.6 写 12.8 / 圆角 7，§4.2.6 写 28 / 16）。改完后标签右键（Herdr 菜单）和其它右键菜单看上去一样。**已做（2026-11-28）**：深浅预览确认后改了 `design/tokens.json` 的 `menu`、`picker` 和 4 份 `menu.js`；颜色选择器跟着菜单（格子 31、圆角 7、色点和图标 14，C3 要求同一家族）；`ui-open-check` 四个弹层都按预期尺寸打开。
- **D3 标签右键用的是 Herdr 自带的 `menu`，不是 awsome-menu**。**定：保持用 Herdr 自带的**。它就是 Herdr 给窗格、终端右键用的同一个菜单（L14：能复用 Herdr 的就复用）；"看上去不一致"由 D2 解决。
- **D4 awsome-config 把备份放在 `~/.config/herdr-mods/`**，在 Herdr 的 app home 之外（官方：mod 只写 app home）。
- 不动：filetree 的 `ctrl-alt-*` 默认键（规则 2 不推荐 `ctrl-alt`，但键位已定，记忆 "keys are settled"）。

## 6. 进度

- [x] P1-1 viewer 读文件（2026-11-28）：本地文件改为监视所在文件夹（`watchFolder`），加 500 毫秒到期闸门，窗口不活跃暂停、回来补读，10 秒兜底；远程文件按设置轮询；`readFile` 只在内容真的变了才重绘。实测：改之前每个副本每 2 秒读整个文件并重绘；改之后窗口不活跃时空闲 20 秒 0 次读取、0 次重绘；活跃时外部改动约 0.4 秒显示（监视器 128 毫秒标脏），每次改动只读 1 次。
- [x] P1-2 filetree（`9ec710a`）：500 毫秒到期闸门代替 10 秒定时器，窗口不活跃不读、回来补读一次；慢仓库退避（读取耗时的 5 倍，最多 60 秒）；不活跃时的监视器事件记下、回来再读。实测（窗口不活跃）：30 秒 0 次 Git、0 次文件夹读取（原来每 10 秒一次 Git）；期间新建的文件回来后 94 毫秒出现，1 次 Git + 1 次文件夹读取。
- [x] P1-2 changes：同样的到期闸门和退避；读取进行中来的请求不再丢、读完补跑一次；切文件夹不再等慢读；不活跃时监视器事件记下、回来再读；转圈的"至少转一圈"不再反复起定时器。实测（窗口不活跃）：30 秒 0 次刷新（原来每 10 秒一次完整刷新，十来个 git 进程）。
- [x] P1-2 config：3 秒的 PowerShell 轮询改为监视 mods 文件夹，有变化才重读；同一时间只读一次；窗口不活跃时记下、回来再读。真实打开设置对话框验证：所有 mod 和设置正常列出，关掉后没有残留的弹出层。
- [x] P1-3 viewer 状态栏（`2882f82`）：光标和按键不再每次都写共享状态（每次写都让所有 mod 重绘）；停顿后第一次立即写，连续移动最多每 150 毫秒写一次。
- [x] P1-3 menu：打开时先用缓存显示，后台每 10 分钟最多重查一次 shell 和 agent；仓库判断按文件夹缓存（"是仓库"的答案）；缓存只在变化时写；`exec` 都有超时。用 `ui-open-check` 真实打开两次，都布局在 548×747。
- [x] 新的自动检查 C17：定时器回调不能是 `async`（它的 `cx` 在第一个 `await` 之后失效，MOD-STANDARDS R1.6）；这次 config 的改动里出现过一次，被我审出来后加了检查。
- [x] P1-4 viewer 着色：**核实后不是问题，不改**。`colorStep` 已经按字符预算（`COLOR_CHARS`）分步处理，而且只在整个任务完成时 `notify` 一次；审计把"每 16 毫秒起一次定时器"当成了"每 16 毫秒重绘一次"。定时器唤醒本身每次不到 1 毫秒（§4.0 定时器审计）。
- [x] P2-5 changes `follow`：去掉 300 毫秒定时器，照官方 `changes` 在 `render(cx)` 开头比较；有副作用的动作（刷新、行菜单动作、加载提交和 diff、写标题和存储）都经 `later` 推迟到渲染之后，每种都有守卫条件和进行中标记；历史图谱翻页在画完未加载完的历史后用一次性定时器检查。实测：Changes 显示时空闲 20 秒 0 次渲染（原来每秒唤醒 3.3 次）；diff 布局变化 32 毫秒跟上、重新加载请求 30 毫秒处理（原来最多 300 毫秒）；处理完 5 秒内 0 次渲染，没有循环。待你试：换到另一个仓库的终端时 Changes 跟着换；历史图谱往下滚能继续加载。
- [x] P2-6 sidebar：250 毫秒的 `checkNew` 只留官方 `spaces` 的那几步（新 space 记时、Git 到期检查、新 space 出现才重绘），Git 部分在窗口不活跃时暂停；我们加的步骤（颜色、分组改名请求、展开当前分组、父子关系、"最近"时间戳、置顶迁移）移到 `render` 开头比较、经 `later` 推迟执行，共享状态只在值变化时写；渲染里不再发 `space.move` 命令、不再写 `localStorage`；Git 兜底 15 秒改为官方的 60 秒；`window()` 加了 `?.`。实测：空闲时新旧版本都不带动其他 mod 重绘（filetree 加载后 40 秒 0 次渲染），这一项收益在于结构和正确性。待你试：分组改名（菜单里 Rename）、工作树嵌套、拖放、置顶、"最近"排序。
- [x] P2-7 tabs：去掉 300 毫秒定时器；面板记忆、标签自动命名在 `render` 开头比较，命令和存储写入经 `later` 推迟；改名重试、面板恢复等待、拖拽超时、已关标签的命名记录过期改为需要时才启动的一次性定时器；标签栏高度的 `layout.resize` 不再在尺寸回调里直接发。live 检查：标签栏正常显示，切换面板后状态正确，无报错。待你试：切 space 时恢复各自的 Files / Changes 面板；新标签自动命名；拖动标签。
- [x] P1-3 tabs 工具栏按钮拖拽的高频写入：**定（2026-11-28）**：共享状态只在拖拽的状态变化时写（开始、生效、目标变了、离开菜单、结束、取消），指针位置留在接收鼠标事件的那个副本里，只重绘它自己。**已做**：鼠标移动时写共享状态的次数从每次 1–2 次降到 0；从 ⋮ 弹层开始的拖拽，在弹层里不动超过 15 秒会当作放弃（和原来的超时一致）。待你试：拖工具栏按钮排序、拖进 ⋮ 隐藏。原来的记录：拖拽位置要被另一个副本读（从溢出菜单开始的拖拽，弹出副本写、标签栏副本画预览），不能简单改成本地字段；要么让标签栏副本自己接收指针事件，要么接受现状（只在拖工具栏按钮时发生，频率低）。
- [x] P4-15（提前做）viewer 死代码：删除从不运行的自带文件树、右键菜单、"发给 agent"、文件管理器等角色，8 个文件、1784 行（viewer 从 6052 行降到 4523 行）；删前逐个名字确认剩余引用为 0。顺带修好三个因为放在死代码里而从未运行的功能：**"Open in" 编辑器列表**（以前永远是空的，现在有 VS Code）、30 天草稿清理、viewer 登记表清理；"Open in" 失败改用 toast 提示。`herdr-app check` 时 `init` 提前返回（R1.13）；无参数打开时是一个空的 viewer。live 冒烟：预览列、文件标签、状态栏、编辑器列表都正常。规格缺口：`Show diff` 从未实现，已在 §4.4 注明归属。
- [x] P2-8 viewer `syncViewer`：去掉每个副本 300 毫秒的定时器；确认框回答、状态栏点击、放大、键盘焦点、清理、登记表清理、认领标签、切换文件、标题、状态项都在 `render` 开头比较，变了才经 `later` 执行；草稿改由编辑器 `change` 事件加一次性定时器触发；光标位置（Herdr 的编辑器没有选区事件）只在编辑器有焦点时每 250 毫秒查一次，失焦就停；行列计算复用 `this.text` 并缓存。实测：打开预览和标签时各渲染几次，之后约 14 秒 0 次渲染，没有循环；状态栏项正常发布。待你试：在编辑器里移动光标时行列跟着变；切换文件、认领标签、放大预览列、未保存草稿。
- [x] P3（9–13）正确性，全部 mod：
  - 渲染里不再写存储、改输入框、发命令（filetree、menu、tabs、sidebar；sidebar 和 tabs 在 P2 已做）。
  - 所有 mod 的 `init` 在 `herdr-app check` 时提前返回，不起进程、不开监视、不写文件（R1.13）。
  - 自定义的 `close()` 改名为 `dismiss()`（config、menu），不再和 Herdr 的清理钩子 `close(cx)` 同名；filetree 和 config 加了真正的 `close(cx)`，取消监视。
  - 每个 `exec` 都有超时（R10.4）。
  - 缩放：`on_size_change` 和事件坐标是含缩放的窗口像素，和设计尺寸比较前除以 `settings().zoom`（statusline、tabs、filetree）。依据是官方 `picker/main.js:268` 的同样写法，以及 AGENTS.md:1130；`herdr.d.ts` 里的"逻辑像素"指的是相对设备像素。
  - filetree：换根时取消旧监视；监视失败时由到期闸门轮询文件夹兜底（R4.5）；`mod.json` 坏了不再让文件树起不来。
  - 图标包的表从模块级改为每个副本各一份（四份共享拷贝一起改）。
  - tabs：快捷键设置 `keys.space_menu` 以前读不进来，修好；命令循环出错不再整个停掉。sidebar 若干小规则（R1.6、R9.2、R5.10）。
  - 验证：9 个 mod 全部 `check passed`，live 无报错；菜单真实打开布局正常；设置对话框打开、内容完整、关掉无残留；整体截图正常。
- [x] D4 已做：awsome-config 的备份现在放在 `data/awsome-config/`（app home 之内）。旧文件夹 `~/.config/herdr-mods/awsome-config` 在 Herdr 每次启动时最多复制一次到新位置，之后不改动、不删除（你可以自己删）。
- [x] P4-19 拆超大文件（行为不变，逐行搬运，方法名无重复，lint、测试、ui-check、`herdr-app check` 全过，live 同步无报错）：
  - changes `views/sidebar.js` 1241 行 → 8 个文件（最大 292 行）
  - sidebar `views/spaces.js` 1316 行 → 8 个文件（最大 257 行）
  - config `main.js` 1168 行 → 341 行 + 7 个文件
  - viewer `views/viewer.js` 1730 行 → 9 个文件（最大 379 行）
  - 拆分中发现：lint（no-undef）抓不到"导入了一个不存在的导出名"，`herdr-app check` 能抓到，所以每次改动都要跑 check。
  - 待你看一眼：Changes 面板、设置对话框、预览和文件标签（拆分后我没法在不打扰你使用的情况下切过去截图）。
- [x] P4-16 一个键一个写入者：filetree、changes 不再写 viewer 的 `slot` 和登记表，改为请求 `preview` / `show` / `keep`（新标签用 `tab.new` 自己登记）；menu 不再写 sidebar 的分组、外观、改名和 `space.colors`，也不再写 statusline 的 `click`，改为请求，计算搬进主人（sidebar `views/requests.js`，纯函数有测试）。新检查 **C18**：写别人前缀的共享键就拦下，只放过 `<owner>.requests` 和 sidebar 接替的 Herdr 原生键。live 同步无报错。**待你实测**（交互我测不了）：文件树单击预览、双击开标签、连点同一个文件（只应有一个标签）；Changes 里点文件预览；右键 space 的 Group / New group / Remove from group；分组的 Rename、Collapse、Ungroup、Appearance（颜色、图标、再点取消）；状态栏的缩进和行尾菜单。
- [x] P4-17 / P4-18（`78aa725`）：`keyFor` 拆成共享的 `key-caption.js`，sidebar 和 tabs 不再带 165 行的 `menu.js`；filetree 的 `platformOf`、`psQuote` 各留一份；剩下 3 处模块级状态都是有意的跨副本缓存，已注释说明。
- [x] Changes 列表虚拟化：**定：不做**。官方 `changes` 的文件列表也不虚拟化（只有 diff 行用 `v_virtual_list`）；运行时文档写明虚拟列表的行里"有几个能分别点击的部分"目前做不到（`gpui-kit.d.ts` 的 `on_item_click` 注释），而我们的行有暂存 / 放弃按钮（VS Code 源代码管理也是悬停时的行内按钮）；超过 `limits.files`（200）已经显示"Showing the first 200 of N changed files."。等运行时放开这条限制再做。
- [x] P5 文件树索引改用现成工具（用户 2026-11-28 定，§4.7）：仓库里 `git ls-files`（按 `.gitignore`，去掉已删文件），仓库外 `rg` 或 `fd`（带同一份排除列表），都没有才退回原来的遍历；匹配仍是子串（和官方 picker 一样）。live 实测：本仓库 1538 个文件 58 毫秒，和 `git ls-files` 一致；仓库外的临时文件夹走 `fd`，`node_modules` 被排除。
- [x] P5 性能第二批：
  - changes：diff 标签只读自己那一个文件（git 进程 6 → 2–4 个），sidebar 面板不变；9 个新测试。
  - filetree：搜索索引建一次时就预先算好小写，按键只做 `includes`；新词是旧词的延续时在旧结果里过滤（测试证明结果一致）；"大小"定时器只在显示大小列时运行。
  - sidebar：每次渲染只读一次 `spaces()` / `panes()`，agent 树和标签窗格先建索引再查，不再逐行复制。
  - 全部 `check passed`，live 同步无报错。待你试：Changes 里打开 diff 标签，标题的增删数和内容和以前一样；文件树搜索；sidebar 显示。

## 7. 重构后的状态（2026-11-28，作为以后开发的基线）

| mod | JS 文件 | 行数（起点） | 最大的文件 | `timer.every`（起点） | 剩下的定时器做什么 |
|---|---|---|---|---|---|
| awsome-viewer | 32 | 4755（6052） | 472 | 2（4） | 500 毫秒文件到期闸门（窗口不活跃暂停）；光标查询，只在编辑器有焦点时 |
| awsome-changes | 25 | 5489（5263） | 734（ui.js） | 1（2） | 500 毫秒 Git 到期闸门，退避，窗口不活跃暂停 |
| awsome-sidebar | 24 | 3620（3438） | 800 | 3（3） | 和官方 `spaces` / `agents` 一样：250 毫秒 Git 到期检查、15 秒机器列表、30 秒"几分钟前"文字；窗口不活跃暂停 |
| awsome-filetree | 18 | 2525（2331） | 1192（main.js） | 2（2） | 500 毫秒 Git 到期闸门；"大小"列显示时才有的 1 秒定时器 |
| awsome-tabs | 12 | 1410（1463） | 351 | 0（1） | — |
| awsome-config | 10 | 1565（1470） | 368 | 0（1） | — |
| awsome-menu | 6 | 795（766） | 410 | 0（0） | — |
| awsome-statusline | 3 | 344（307） | 173 | 0（0） | — |
| awsome-icons | 2 | 138（137） | 80 | 0（0） | — |

- 不再用定时器跟随 Herdr 的数据（官方 R2.2）；剩下的定时器都是官方允许的"外部数据的到期闸门"或时钟，并在窗口不活跃时暂停。
- 每个共享键只有一个写入者（C18）；只有 changes 写 Git（C16）；定时器回调不 async（C17）；lint（未定义名字）和 Node 测试（55 个）在提交前自动运行。
- 行数有的变多：拆文件加了导入行和注释，sidebar 和 changes 新增了请求处理和测试用的纯函数；viewer 删了 1784 行死代码。
- 还没拆的大文件：filetree `main.js`（1192 行，P4 第一刀拆过一次）、changes `views/ui.js`（734 行，界面组件）。以后改到它们时顺手按职责拆。
- 2026-11-28 这四项都按最佳实践定了（见第 5、6 节）：P1-3 已做；D2 已改成 Herdr 菜单的值；D3 保持 Herdr 自带菜单；Changes 列表不虚拟化。

