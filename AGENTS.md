# AGENTS.md

## 项目概述
智能日期命名器（Wails File Renamer）：基于 Wails v2（Go + React + TypeScript）的跨平台桌面文件批量重命名工具，支持 Windows 11 与 macOS。支持拖拽文件或文件夹进入窗口，提取文件创建时间生成 `YYYY.MM.DD` 日期前缀（可通过开关自由启用或关闭），并提供行内微调、冲突自动编号、批量执行、单条撤回、文件管理器定位、窗口置顶与主题切换（自动 / 浅色 / 深色）。

## 技术栈
- 后端：Go 1.25 + Wails v2 (`github.com/wailsapp/wails/v2 v2.13.0`)
- 前端：React 19 + TypeScript + Vite 7
- UI 与样式：Tailwind CSS v3 + shadcn/ui 组件 + Radix UI (`radix-ui`) + `lucide-react`
- 包管理器：npm（位于 `frontend/`）

## 项目结构
```text
.
├── main.go                       # Wails 应用入口、窗口配置与文件拖放启用
├── app.go                        # Go 后端核心逻辑（元数据提取、重命名、撤回、置顶、定位）
├── ctime_darwin.go               # macOS 文件创建时间（Birthtimespec）读取
├── ctime_windows.go              # Windows 文件创建时间（CreationTime）读取
├── ctime_linux.go                # Linux/Unix 文件时间兜底读取
├── wails.json                    # Wails 项目构建与前端脚本配置
├── go.mod / go.sum               # Go 模块依赖
├── .github/workflows/release.yml # GitHub Actions 多平台构建与 Release 发布工作流
├── build/                        # 图标、plist、manifest 与打包输出目录（build/bin 已忽略）
└── frontend/
    ├── index.html
    ├── package.json
    ├── tailwind.config.js        # Tailwind v3 主题颜色映射（HSL 变量支持透明度）
    ├── postcss.config.js
    ├── vite.config.ts
    ├── wailsjs/                  # Wails 自动生成的 Go 绑定与运行时 JS/TS 封装
    └── src/
        ├── main.tsx              # React 渲染入口
        ├── style.css             # Tailwind 入口与浅色/深色 HSL 主题变量
        ├── App.tsx               # 主界面与状态编排（前缀开关、主题切换、列表与日志）
        ├── lib/utils.ts          # 样式合并工具 cn()
        └── components/ui/        # button / card / badge / scroll-area / switch
```

## 运行与开发
- 前端依赖安装：`cd frontend && npm install`
- 启动开发调试：`wails dev`
- 环境变量：本项目为纯本地桌面工具，无外部 API 密钥；**严禁在仓库中硬编码密钥、个人路径或敏感信息**。

## 构建验证
- 前端检查与构建：`cd frontend && npm run build`（执行 `tsc && vite build`）
- macOS 构建：`wails build`（如未修改 `app.go` 导出签名，可使用 `wails build -skipbindings`）
- Windows 交叉编译：`wails build -platform windows/amd64 -skipbindings`
- 每次修改后须至少运行 `cd frontend && npm run build` 和 `go build ./...`（或 `wails build`）确认编译无误。

## 规范与红线
- 修改 UI 样式时注意项目使用 **Tailwind CSS v3**，主题色使用 `hsl(var(--...) / <alpha-value>)`，避免引入仅限 Tailwind v4 的语法。
- 修改 `app.go` 导出方法签名后需同步重新生成 `frontend/wailsjs`。
- **严禁提交** 编译产物（`build/bin`、根目录二进制文件）、`node_modules`、`frontend/dist`、`.DS_Store` 以及任何密钥或本机隐私路径。

## 自动发布（CI / Release）
- 工作流文件：`.github/workflows/release.yml`
- 触发方式：推送 `v*` 标签（如 `git tag v1.0.0 && git push origin v1.0.0`）或手动触发 `workflow_dispatch`
- 产出附件：`wails-file-renamer-windows-amd64.exe`、`wails-file-renamer-macos-universal.zip`、`SHA256SUMS.txt`
