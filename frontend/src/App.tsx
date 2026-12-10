import { useEffect, useRef, useState } from "react";
// 导入 Wails 自动生成的 Go 逻辑 JS 绑定方法
import { GetItemsMetadata, ExecuteRename, UndoRename, RevealInFinder, ToggleAlwaysOnTop } from "../wailsjs/go/main/App";
import { EventsOn } from "../wailsjs/runtime";

// 导入 lucide-react 高清矢量图标
import { 
  Pin, 
  X, 
  ArrowRight, 
  Undo2, 
  Folder, 
  File, 
  Sparkles,
  History,
  FolderOpen,
  Info,
  Loader2,
  ExternalLink,
  Calendar,
  Sun,
  Moon,
  Monitor
} from "lucide-react";

// 导入 shadcn/ui 组件
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";

type ThemeMode = "system" | "light" | "dark";

const THEME_STORAGE_KEY = "wails-renamer-theme-mode";
const AUTO_DATE_PREFIX_STORAGE_KEY = "wails-renamer-auto-date-prefix";

// 待重命名的临时项数据接口
interface PendingItem {
  path: string;              // 文件原始绝对路径
  name: string;              // 原始文件名
  createdDate: string;       // 格式化后的 ctime (YYYY-MM-DD)
  customTargetName: string;  // 待命名目标文件名（可由用户手动编辑）
  isTargetNameEdited: boolean; // 用户是否手动修改过该项的目标名称
  isDir: boolean;            // 是否为文件夹
}

// 历史操作记录数据接口
interface RenameRecord {
  id: string;                // 唯一标识符
  originalPath: string;      // 原始路径
  originalName: string;      // 原始文件名
  newPath: string;           // 重命名后的绝对路径
  newName: string;           // 重命名后的新名称
  status: "success" | "skipped" | "error" | "undone"; // 处理状态
  errorMessage?: string;     // 错误详情
  time: string;              // 操作发生的时间
  isDir: boolean;            // 是否为文件夹
}

export default function App() {
  // --- 置顶、前缀开关、主题与处理状态 ---
  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState(false); // 窗口是否置顶
  const [autoAddDatePrefix, setAutoAddDatePrefix] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_DATE_PREFIX_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const autoAddDatePrefixRef = useRef(autoAddDatePrefix);
  autoAddDatePrefixRef.current = autoAddDatePrefix;

  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark" || saved === "system") {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return "system";
  });

  const [pendingItems, setPendingItems] = useState<PendingItem[]>([]); // 待重命名队列
  const [records, setRecords] = useState<RenameRecord[]>([]); // 历史日志
  const [isProcessing, setIsProcessing] = useState(false); // 是否正在处理中

  // --- 统计数据计算 ---
  const successCount = records.filter(r => r.status === "success").length;
  const skippedCount = records.filter(r => r.status === "skipped").length;
  const errorCount = records.filter(r => r.status === "error").length;

  // --- 主题模式切换与系统暗色模式同步 ---
  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // ignore storage errors
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const isDark = themeMode === "dark" || (themeMode === "system" && mediaQuery.matches);
      document.documentElement.classList.toggle("dark", isDark);
    };

    applyTheme();
    mediaQuery.addEventListener("change", applyTheme);
    return () => mediaQuery.removeEventListener("change", applyTheme);
  }, [themeMode]);

  // --- 持久化自动添加日期前缀开关，并实时更新未手动编辑项的预览名称 ---
  useEffect(() => {
    try {
      localStorage.setItem(AUTO_DATE_PREFIX_STORAGE_KEY, String(autoAddDatePrefix));
    } catch {
      // ignore storage errors
    }

    setPendingItems(prev =>
      prev.map(item => {
        if (item.isTargetNameEdited) return item;
        return {
          ...item,
          customTargetName: computeDefaultTargetName(item.name, item.createdDate, autoAddDatePrefix),
        };
      })
    );
  }, [autoAddDatePrefix]);

  // --- 防止 Webview 默认拖拽文件时打开/导航行为 ---
  useEffect(() => {
    const handleDragOver = (e: DragEvent) => e.preventDefault();
    const handleDrop = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDrop);
    };
  }, []);

  // --- 挂载时监听 Wails 原生文件拖放事件 ---
  useEffect(() => {
    const unsubscribe = EventsOn("wails-file-drop", (paths: string[]) => {
      if (paths && paths.length > 0) {
        handleLoadMetadata(paths);
      }
    });
    return () => {
      unsubscribe();
    };
  }, []);

  // 格式化创建日期为 YYYY.MM.DD 默认格式
  function formatCtime(dateStr: string): string {
    const parts = dateStr.split("-");
    if (parts.length < 3) return dateStr;
    const [y, m, d] = parts;
    return `${y}.${m}.${d}`;
  }

  // 校验文件名是否已经含有任何已知格式的日期前缀，避免重复累加
  function hasDatePrefix(name: string): boolean {
    return /^\d{4}-\d{2}-\d{2}/.test(name) ||
      /^\d{4}\.\d{2}\.\d{2}/.test(name) ||
      /^\d{4}-\d{2}/.test(name);
  }

  // 计算默认的目标文件名 (默认格式: YYYY.MM.DD文件名，无分隔符)
  // 原文件名以数字开头时用下划线分隔，避免日期与数字连读产生歧义
  function computeDefaultTargetName(originalName: string, createdDate: string, addDatePrefix: boolean) {
    if (!addDatePrefix || hasDatePrefix(originalName)) {
      return originalName; // 关闭自动日期前缀或已包含日期前缀，保持原样
    }
    const datePart = formatCtime(createdDate);
    const separator = /^[0-9]/.test(originalName) ? "_" : "";
    return `${datePart}${separator}${originalName}`;
  }

  // --- 当拖拽文件入窗口时：调用 Go 解析元数据装载到预览列表中 ---
  async function handleLoadMetadata(paths: string[]) {
    try {
      const rawMetadata = await GetItemsMetadata(paths);

      const loadedItems: PendingItem[] = rawMetadata.map(meta => {
        const defaultTarget = computeDefaultTargetName(
          meta.name,
          meta.created_date,
          autoAddDatePrefixRef.current
        );
        return {
          path: meta.path,
          name: meta.name,
          createdDate: meta.created_date,
          customTargetName: defaultTarget,
          isTargetNameEdited: false,
          isDir: meta.is_dir,
        };
      });

      // 追加到队列（过滤重复路径，防止重复拖放同一文件）
      setPendingItems(prev => {
        const existingPaths = new Set(prev.map(item => item.path));
        const filteredNew = loadedItems.filter(item => !existingPaths.has(item.path));
        return [...prev, ...filteredNew];
      });
    } catch (err) {
      console.error("获取元数据失败:", err);
    }
  }

  // --- 手动修改指定单条文件的重命名目标文件名 ---
  function handleUpdateSingleName(index: number, newTargetName: string) {
    setPendingItems(prev => {
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        customTargetName: newTargetName,
        isTargetNameEdited: true, // 标记为已手动定制
      };
      return copy;
    });
  }

  // --- 移除队列中的某一个待重命名文件 ---
  function handleRemovePendingItem(index: number) {
    setPendingItems(prev => prev.filter((_, i) => i !== index));
  }

  // --- 点击确认重命名：执行批量文件更名操作 ---
  async function handleExecuteBatchRename() {
    if (pendingItems.length === 0 || isProcessing) return;
    setIsProcessing(true);

    try {
      // 构造成后端需要的 RenameInstruction 数组结构
      const itemsToRename = pendingItems.map(item => ({
        original_path: item.path,
        target_name: item.customTargetName,
      }));

      // 调用 Go 后端执行命令 (默认冲突 separator = "", useBrackets = true, 效果如 `文件名(1).txt`)
      const rawResults = await ExecuteRename(itemsToRename, "", true);

      const nowStr = new Date().toLocaleTimeString();
      const newRecords: RenameRecord[] = rawResults.map((res, index) => ({
        id: `${Date.now()}-${index}`,
        originalPath: res.original_path,
        originalName: res.original_name,
        newPath: res.new_path,
        newName: res.new_name,
        status: res.status as any,
        errorMessage: res.error_message || undefined,
        time: nowStr,
        isDir: res.is_dir,
      }));

      // 导入审计日志并清空待处理队列
      setRecords(prev => [...newRecords, ...prev]);
      setPendingItems([]);
    } catch (err) {
      console.error("批量重命名失败:", err);
    } finally {
      setIsProcessing(false);
    }
  }

  // --- 撤回重命名操作：还原单条历史记录文件为旧路径 ---
  async function handleUndoRename(recordId: string) {
    const record = records.find(r => r.id === recordId);
    if (!record || record.status !== "success") return;

    try {
      // 呼叫 Go 后端撤回命令
      await UndoRename(record.newPath, record.originalPath);

      // 更新该条记录的状态为 "undone" (已撤回)
      setRecords(prev =>
        prev.map(r => r.id === recordId ? { ...r, status: "undone" as const } : r)
      );
    } catch (err) {
      console.error("撤回操作失败:", err);
      alert(String(err));
    }
  }

  // --- 置顶切换 ---
  async function handleTogglePin() {
    const targetState = !isAlwaysOnTop;
    try {
      await ToggleAlwaysOnTop(targetState);
      setIsAlwaysOnTop(targetState);
    } catch (err) {
      console.error("修改窗口置顶失败:", err);
    }
  }

  // --- 定位文件 ---
  async function handleReveal(path: string) {
    try {
      await RevealInFinder(path);
    } catch (err) {
      console.error("定位文件失败:", err);
    }
  }

  // --- 切换主题模式（跟随系统 -> 浅色 -> 深色） ---
  function handleCycleTheme() {
    setThemeMode(prev => {
      if (prev === "system") return "light";
      if (prev === "light") return "dark";
      return "system";
    });
  }

  const themeLabel = themeMode === "light" ? "浅色" : themeMode === "dark" ? "深色" : "自动";

  return (
    <div 
      data-file-drop-target
      className="flex flex-col h-screen max-w-2xl mx-auto p-5 select-none bg-background text-foreground overflow-hidden font-sans"
    >
      {/* 顶部标题区及主题/置顶控制 (Header) */}
      <header className="flex justify-between items-center mb-3 pb-3 border-b border-border gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-sm flex-shrink-0">
            <Sparkles className="w-5 h-5 text-primary" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-tight text-foreground truncate">智能日期命名器</h1>
            <p className="text-xs text-muted-foreground truncate">提取文件创建时间重命名，支持手动定制及撤回</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {/* 主题切换按钮 */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleCycleTheme}
            className="h-8 gap-1.5 rounded-full px-3 text-muted-foreground hover:text-foreground"
            title={`当前主题：${themeLabel}（点击切换 自动 / 浅色 / 深色）`}
          >
            {themeMode === "light" ? (
              <Sun className="w-3.5 h-3.5 text-amber-500" />
            ) : themeMode === "dark" ? (
              <Moon className="w-3.5 h-3.5 text-primary" />
            ) : (
              <Monitor className="w-3.5 h-3.5" />
            )}
            <span className="text-xs font-medium">{themeLabel}</span>
          </Button>

          {/* 窗口最前置顶按钮 */}
          <Button
            variant={isAlwaysOnTop ? "default" : "outline"}
            size="sm"
            onClick={handleTogglePin}
            className={`h-8 gap-1.5 rounded-full px-3 transition-all ${
              isAlwaysOnTop 
                ? "bg-primary text-primary-foreground shadow-md shadow-primary/20 border-primary" 
                : "text-muted-foreground hover:text-foreground"
            }`}
            title={isAlwaysOnTop ? "取消窗口置顶" : "保持窗口最前"}
          >
            <Pin className={`w-3.5 h-3.5 ${isAlwaysOnTop ? "rotate-45 text-primary-foreground" : "text-muted-foreground"}`} />
            <span className="text-xs font-medium">保持最前</span>
          </Button>
        </div>
      </header>

      {/* 命名规则快捷开关栏 */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 mb-4 rounded-xl border border-border bg-card shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`flex items-center justify-center w-7 h-7 rounded-lg border transition-colors flex-shrink-0 ${
            autoAddDatePrefix
              ? "bg-primary/10 text-primary border-primary/20"
              : "bg-muted text-muted-foreground border-border"
          }`}>
            <Calendar className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <label
                htmlFor="auto-date-prefix-switch"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                自动添加日期前缀
              </label>
              <Badge
                variant={autoAddDatePrefix ? "outline" : "secondary"}
                className={`text-[10px] px-1.5 py-0 h-4 font-mono ${
                  autoAddDatePrefix
                    ? "bg-primary/10 text-primary border-primary/25"
                    : "text-muted-foreground"
                }`}
              >
                {autoAddDatePrefix ? "YYYY.MM.DD" : "已关闭"}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              {autoAddDatePrefix
                ? "拖入后自动在文件名前拼接创建日期（已有日期前缀则跳过）"
                : "关闭后保留原文件名，仅按右侧输入框手动修改结果重命名"}
            </p>
          </div>
        </div>

        <Switch
          id="auto-date-prefix-switch"
          checked={autoAddDatePrefix}
          onCheckedChange={setAutoAddDatePrefix}
          aria-label="自动添加日期前缀开关"
        />
      </div>

      {/* 主工作区 */}
      <main className="flex-1 flex flex-col gap-4 min-h-0">

        {/* 待处理队列 (Staging Area) */}
        {pendingItems.length > 0 ? (
          <Card className="flex-1 flex flex-col min-h-0 border border-border bg-card overflow-hidden shadow-md rounded-2xl">
            <CardHeader className="flex flex-row justify-between items-center p-4 border-b border-border bg-muted/40 space-y-0">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                待重命名预览
                <Badge variant="secondary" className="px-1.5 py-0.5 text-[10px] font-mono rounded">
                  {pendingItems.length}
                </Badge>
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-[10px] px-2 text-muted-foreground hover:text-destructive transition-colors"
                onClick={() => setPendingItems([])}
              >
                全部取消
              </Button>
            </CardHeader>

            {/* 待命名文件卡列表 */}
            <CardContent className="flex-1 min-h-0 p-0">
              <ScrollArea className="h-full">
                <div className="p-4 space-y-2">
                  {pendingItems.map((item, index) => (
                    <div 
                      key={item.path} 
                      className="flex flex-col gap-2 p-3 rounded-xl bg-muted/40 border border-border/70 hover:bg-muted/60 transition-all shadow-sm"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <div className="flex items-center gap-1.5 truncate max-w-[450px]">
                          {item.isDir ? (
                            <Folder className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                          ) : (
                            <File className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                          )}
                          <span className="text-[10px] text-muted-foreground truncate font-mono" title={item.path}>
                            {item.path}
                          </span>
                        </div>

                        {/* 移除此项 */}
                        <button
                          className="text-muted-foreground/70 hover:text-destructive hover:scale-110 text-xs p-1 transition-all rounded"
                          onClick={() => handleRemovePendingItem(index)}
                          title="排除此项目"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs text-foreground font-medium truncate max-w-[180px]" title={item.name}>
                          {item.name}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />

                        {/* 手动定制文件名的输入框 */}
                        <input
                          type="text"
                          value={item.customTargetName}
                          onChange={(e) => handleUpdateSingleName(index, e.target.value)}
                          className={`flex-1 min-w-0 h-8 text-xs bg-background text-foreground placeholder:text-muted-foreground border rounded-lg px-2.5 focus:ring-2 focus:ring-ring/40 focus:border-primary focus:outline-none transition-all select-text ${
                            item.isTargetNameEdited
                              ? "border-primary ring-1 ring-primary/25 font-medium"
                              : "border-input"
                          }`}
                          title="点击此输入框可手动定制最终名称"
                          placeholder="请输入最终名称（带扩展名）"
                        />

                        {item.isTargetNameEdited && (
                          <Badge variant="outline" className="text-[9px] text-primary border-primary/35 bg-primary/10 px-1.5 py-0 font-medium">
                            已定制
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </CardContent>

            {/* 执行重命名的触发动作 */}
            <CardFooter className="p-4 border-t border-border bg-muted/25 flex justify-end">
              <Button
                variant="default"
                size="sm"
                onClick={handleExecuteBatchRename}
                disabled={isProcessing}
                className="text-xs px-5 h-9 rounded-xl shadow-lg shadow-primary/10 transition-all font-medium"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin mr-1.5" />
                    正在重命名...
                  </>
                ) : (
                  `开始重命名 (${pendingItems.length}个项目)`
                )}
              </Button>
            </CardFooter>
          </Card>
        ) : (
          /* 拖放投放区域 (Landing Zone) */
          <Card 
            data-file-drop-target
            className="drop-card flex-1 flex flex-col justify-center border-2 border-dashed border-border hover:border-primary/50 bg-card/60 transition-all duration-300 rounded-2xl shadow-sm"
          >
            <CardContent className="flex flex-col items-center justify-center p-12 text-center">
              <div className="flex flex-col items-center gap-3 max-w-[280px]">
                <div className="w-12 h-12 rounded-full bg-muted/60 border border-border flex items-center justify-center text-muted-foreground">
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground mb-1">拖拽文件或文件夹到这里</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    支持批量多选，拖入文件夹将重命名目录本身。
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 历史审计与撤回面板 (Audit Log Panel) */}
        {records.length > 0 && (
          <Card className="flex-[0.8] flex flex-col min-h-0 border border-border bg-card overflow-hidden rounded-2xl shadow-md">
            <CardHeader className="flex flex-row justify-between items-center p-4 border-b border-border bg-muted/40 space-y-0">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-muted-foreground" />
                操作记录
              </CardTitle>

              <div className="flex items-center gap-4">
                <div className="flex gap-2 text-[10px] font-medium">
                  <span className="text-emerald-600 dark:text-emerald-400">成功 {successCount}</span>
                  {skippedCount > 0 && <span className="text-amber-600 dark:text-amber-500">跳过 {skippedCount}</span>}
                  {errorCount > 0 && <span className="text-red-600 dark:text-red-400">失败 {errorCount}</span>}
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-[10px] px-2 text-muted-foreground hover:text-destructive rounded transition-colors"
                  onClick={() => setRecords([])}
                >
                  清除
                </Button>
              </div>
            </CardHeader>

            <CardContent className="flex-1 min-h-0 p-0">
              <ScrollArea className="h-full">
                <div className="p-4 space-y-2">
                  {records.map((record) => (
                    <div 
                      key={record.id} 
                      className="flex items-center gap-3 p-3 rounded-xl bg-muted/35 border border-border/60 hover:bg-muted/55 transition-colors shadow-sm"
                    >
                      {/* 操作状态 Badge */}
                      <div className="flex-shrink-0">
                        {record.status === "success" && (
                          <Badge className="bg-emerald-500/10 hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-medium text-[9px] rounded-md px-1.5 py-0.5">
                            成功
                          </Badge>
                        )}
                        {record.status === "skipped" && (
                          <Badge className="bg-amber-500/10 hover:bg-amber-500/10 text-amber-600 dark:text-amber-500 border border-amber-500/20 font-medium text-[9px] rounded-md px-1.5 py-0.5">
                            跳过
                          </Badge>
                        )}
                        {record.status === "error" && (
                          <Badge className="bg-red-500/10 hover:bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 font-medium text-[9px] rounded-md px-1.5 py-0.5">
                            失败
                          </Badge>
                        )}
                        {record.status === "undone" && (
                          <Badge className="bg-muted hover:bg-muted text-muted-foreground border border-border font-medium text-[9px] rounded-md px-1.5 py-0.5">
                            已撤销
                          </Badge>
                        )}
                      </div>

                      {/* 文件名更变细节流 */}
                      <div className="flex-1 min-w-0 text-xs">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {record.isDir ? (
                            <Folder className="w-3 h-3 text-blue-500/70 flex-shrink-0" />
                          ) : (
                            <File className="w-3 h-3 text-muted-foreground/60 flex-shrink-0" />
                          )}
                          
                          {record.status === "success" ? (
                            <>
                              <span className="text-muted-foreground line-through truncate max-w-[160px] font-mono" title={record.originalName}>
                                {record.originalName}
                              </span>
                              <ArrowRight className="w-3 h-3 text-muted-foreground/45 flex-shrink-0" />
                              <span className="font-semibold text-foreground/90 truncate max-w-[160px] font-mono" title={record.newName}>
                                {record.newName}
                              </span>
                            </>
                          ) : record.status === "undone" ? (
                            <>
                              <span className="text-muted-foreground truncate max-w-[160px] font-mono" title={record.originalName}>
                                {record.originalName}
                              </span>
                              <ArrowRight className="w-3 h-3 text-muted-foreground/45 flex-shrink-0" />
                              <span className="text-muted-foreground line-through truncate max-w-[160px] font-mono" title={record.newName}>
                                {record.newName}
                              </span>
                            </>
                          ) : record.status === "skipped" ? (
                            <>
                              <span className="text-foreground/80 font-mono truncate max-w-[200px]" title={record.originalName}>
                                {record.originalName}
                              </span>
                              <Badge variant="outline" className="text-[9px] text-amber-600 dark:text-amber-500 border-amber-500/20 px-1 py-0">
                                已含日期
                              </Badge>
                            </>
                          ) : (
                            <>
                              <span className="text-muted-foreground font-mono truncate max-w-[200px]" title={record.originalName}>
                                {record.originalName}
                              </span>
                              <span className="text-[9px] text-red-500/90 font-medium flex items-center gap-0.5">
                                <Info className="w-2.5 h-2.5" />
                                {record.errorMessage}
                              </span>
                            </>
                          )}
                        </div>

                        {/* 时间与物理路径 */}
                        <div className="flex items-center gap-2 mt-1 text-[9px] text-muted-foreground/60">
                          <span>{record.time}</span>
                          <span className="truncate max-w-[280px] font-mono" title={record.status === "success" ? record.newPath : record.originalPath}>
                            {record.status === "success" ? record.newPath : record.originalPath}
                          </span>
                        </div>
                      </div>

                      {/* 操作控制区 (定位文件 / 撤回) */}
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {/* 撤回按钮 */}
                        {record.status === "success" && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-[10px] px-2.5 text-primary border-primary/20 hover:bg-primary/5 hover:border-primary/45 rounded-lg flex items-center gap-1"
                            onClick={() => handleUndoRename(record.id)}
                            title="撤销此次重命名并复原文件"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            撤回
                          </Button>
                        )}

                        {/* 定位按钮 */}
                        {(record.status === "success" || record.status === "undone") && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 hover:bg-accent text-muted-foreground hover:text-foreground rounded-lg"
                            onClick={() => handleReveal(record.status === "success" ? record.newPath : record.originalPath)}
                            title="在访达/资源管理器中显示"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
