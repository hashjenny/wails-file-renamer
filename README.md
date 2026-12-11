# Wails File Renamer（智能日期命名器）

基于 **Wails v2 + Go + React + TypeScript** 构建的跨平台桌面文件批量重命名工具，支持 **Windows 11** 与 **macOS**。

## 功能特性

- **拖拽导入**：将文件或文件夹批量拖入窗口即可加入待重命名队列（拖入目录将重命名目录本身）。
- **自动添加日期前缀（可开关）**：
  - 默认开启，按文件创建时间自动生成 `YYYY.MM.DD` 前缀（文件名以数字开头时自动以 `_` 分隔，已含日期前缀则自动跳过）。
  - 可通过顶部**自动添加日期前缀**开关随时关闭；关闭后保留原文件名，仅按手动编辑结果重命名，并实时联动更新未手动修改的预览项。
- **行内自定义**：支持在待重命名队列中直接修改目标文件名，并标示“已定制”状态。
- **冲突自动递增**：目标文件名已存在时自动追加 `(1)`、`(2)` 等序号防止覆盖。
- **操作日志与撤回**：记录每次重命名结果（成功 / 跳过 / 失败 / 已撤销），支持单条一键撤回及在访达 / 资源管理器中定位文件。
- **窗口置顶与主题切换**：支持一键“保持最前”，以及 **自动（跟随系统）/ 浅色 / 深色** 三态主题切换。

## 技术栈

- **桌面壳 & 后端**：Go 1.25 + Wails v2 (`v2.13.0`)
- **前端**：React 19 + TypeScript + Vite 7
- **界面样式**：Tailwind CSS v3 + shadcn/ui + Radix UI + Lucide Icons

## 开发与构建

### 前置要求

- Go 1.25+
- Node.js & npm
- Wails CLI v2

### 本地调试

```bash
# 安装前端依赖
cd frontend && npm install && cd ..

# 启动 Wails 热重载开发模式
wails dev
```

### 生产构建

```bash
# 构建前端资源
cd frontend && npm run build && cd ..

# 构建当前平台应用（macOS 生成 build/bin/wails-file-renamer.app）
wails build

# 在 macOS 上交叉编译 Windows 64 位版本（生成 build/bin/wails-file-renamer.exe）
wails build -platform windows/amd64 -skipbindings
```

## 下载与自动发布（GitHub Releases）

项目已配置 GitHub Actions 自动构建工作流（[.github/workflows/release.yml](./.github/workflows/release.yml)）：

- **直接下载**：前往仓库主页右侧 **Releases** 页面下载对应平台产物：
  - Windows 11：`wails-file-renamer-windows-amd64.exe`
  - macOS（Apple Silicon / Intel 通用）：`wails-file-renamer-macos-universal.zip`（解压后即可运行 `.app`）
  - 校验文件：`SHA256SUMS.txt`
- **触发新版本发布**：
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
  也可在 GitHub 仓库 **Actions -> Release -> Run workflow** 手动输入 tag 触发发布。

## 项目结构

详见 [AGENTS.md](./AGENTS.md)。
