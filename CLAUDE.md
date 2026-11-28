# awsome-herdr

Clyde 的 Herdr 配置仓库：`mods/` 下 9 个 mod（`awsome-*`，改自 munza/herdr-mods 和 cybertron288/herdr-mods）、`config/` 下的布局和键位、`install.sh` / `sync.sh`。

**用中文和用户交流；文档、需求写中文；代码、代码注释、界面文字、提交说明用英文。**

开工前读 `docs/RULES.md`（人工规则、Herdr API 参考、界面判断的意图）和 `docs/REQUIREMENTS.md`（需求、决定、设计系统、键位、待办）。能被程序检查的规则只在检查里，不在文档里写第二遍。

## 常用命令

- `npm run check`：**提交前必跑**，一次跑完所有检查（钩子也会自动跑）。
- `herdr-app check mods/<name>`：加载一个 mod 并检查，改完必跑。`herdr-app status` 看 `errors`；`herdr-app shot <file.png>` 截取窗口，之后读图。
- `./install.sh`：把 mod、布局、键位、设置装进 `~/.config/herdr-app`（`HERDR_APP_HOME` 可改），旧文件移进备份目录、不删除；Windows 上在 Git Bash 里运行。`./sync.sh`：从 Herdr 目录把 mod 和布局同步回仓库。`sh scripts/live-sync.sh <mod>…`：把改好的 mod 装进正在用的 Herdr。
- 切面板：`herdr-app do layout.select '{"stack":"panel-body","child":"changes"}'`（或 `files`）。

## 做功能的流程

1. **先看别人怎么做，再看接口，最后才动手**：查 herdr.dev/mods 和 GitHub 上的同类 mod，把 `gpui-kit.d.ts` 和 `herdr.d.ts` 搜全；借鉴思路，不搬运整块功能，要复制代码片段先问用户。
2. **写胶水，不自研功能**：Herdr 自带命令和组件 → 纯 JS 的 npm 库打成单文件 → 成熟命令行工具。开工前先做小验证（能打包、`herdr-app check` 通过、能跑通一次）；自己写的逻辑变多时先告诉用户。
3. **mod 只消费外部工具、呈现结果**，不为项目的工具负责；每个功能的规格先写"边界"一段（`docs/REQUIREMENTS.md` §4.0）。设置都走 `awsome-config`。
4. **只做用户要求的**；代码现状不是规格，和 REQUIREMENTS 不一致先列给用户，不改已确认的决定。小的 UI 细节自己决定，只问方向级问题。
5. **界面先定稿，再动手**（用户不接受半成品和返工）：先查常见软件的做法和 Herdr 自己的同类元素 → 一次定全规格写进 REQUIREMENTS（含有去有回）→ 动手前用 `ui-ux-pro-max` 对照 → 临时预览 mod 深浅两套截图，**用户确认**后才改正式代码 → 做完用程序确认真的显示出来，再核对截图，交互列清单请用户试。细则在 `docs/RULES.md` 的"界面与设计系统"。
6. 三平台通用（Windows、macOS、Linux），脚本用 POSIX sh。键位已定，不增不改，除非用户要求。

## 在这个仓库里踩过的坑（检查抓不到的）

- **一个视图渲染太久会被 Herdr 打断**：面板卡在 "Loading…"，顶部出现 "This view could not be re-rendered"，没有日志。写长列表先量（`awsome-changes` 的 `limits.files` 是 200，600 渲染不完）。
- **虚拟列表渲染出空白**但 `status` 的 `errors` 是空：先怀疑行里注册了事件处理；查"静默空白"就在渲染回调里临时 `try/catch`，把错误画进面板。
- 挪走一个正在运行的 mod，窗口会一直报 `... does not exist`，重启 Herdr 才消失，不影响使用。
- 我发出去的命令里，成对的反斜杠 `\\` 会被合并成一个：不要依赖反斜杠字面量，用 `String.fromCharCode(92)`，用 `[/]` 代替 `\/`（"上一级"按钮因此失效过）。改文件用 Edit / Write，不用脚本整体重写。
- 我只能截图，不能点击、右键、拖拽：静态界面自己拍图确认，交互的手感请用户操作后反馈。

## 仓库约定

- 许可证和上游改动记录，等到发布 mod 时再统一处理。
