package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct代表Wails应用
type App struct {
	ctx context.Context
}

// NewApp 创建一个新的 App 结构体
func NewApp() *App {
	return &App{}
}

// startup 在应用启动时调用，保存上下文并监听文件拖放事件
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	wailsRuntime.OnFileDrop(ctx, func(x, y int, paths []string) {
		wailsRuntime.EventsEmit(ctx, "wails-file-drop", paths)
	})
}

// ItemMetadata 包含文件/文件夹元信息
type ItemMetadata struct {
	Path        string `json:"path"`
	Name        string `json:"name"`
	CreatedDate string `json:"created_date"`
	IsDir       bool   `json:"is_dir"`
}

// RenameInstruction 包含重命名操作指令
type RenameInstruction struct {
	OriginalPath string `json:"original_path"`
	TargetName   string `json:"target_name"`
}

// RenameResult 表示重命名操作执行的反馈结果
type RenameResult struct {
	OriginalPath string  `json:"original_path"`
	OriginalName string  `json:"original_name"`
	NewPath      string  `json:"new_path"`
	NewName      string  `json:"new_name"`
	Status       string  `json:"status"` // "success" | "skipped" | "error"
	ErrorMessage *string `json:"error_message"`
	IsDir        bool    `json:"is_dir"`
}

// normalizePath 去掉路径末尾的分隔符，避免拖拽目录时部分平台对结尾斜杠处理异常
func normalizePath(p string) string {
	if p == "" {
		return p
	}
	return filepath.Clean(p)
}

// GetItemsMetadata 获取拖入文件或文件夹的元数据列表（ctime 自动计算）
func (a *App) GetItemsMetadata(paths []string) []ItemMetadata {
	var results []ItemMetadata
	for _, p := range paths {
		p = normalizePath(p)
		// 转换绝对路径与文件名
		absPath, err := filepath.Abs(p)
		if err != nil {
			absPath = p
		}
		name := filepath.Base(absPath)

		// 提取 ctime
		birthTime := getBirthTime(absPath)
		createdDate := birthTime.Format("2006-01-02")

		// 检查是否为目录
		isDir := false
		if info, err := os.Stat(absPath); err == nil {
			isDir = info.IsDir()
		}

		results = append(results, ItemMetadata{
			Path:        absPath,
			Name:        name,
			CreatedDate: createdDate,
			IsDir:       isDir,
		})
	}
	return results
}

// getUniquePath 查重冲突自动递增机制（生成如 _1, _(1) 后缀）
func getUniquePath(targetPath string, separator string, useBrackets bool) string {
	if _, err := os.Stat(targetPath); os.IsNotExist(err) {
		return targetPath
	}

	dir := filepath.Dir(targetPath)
	ext := filepath.Ext(targetPath)
	stem := strings.TrimSuffix(filepath.Base(targetPath), ext)

	counter := 1
	for {
		var suffix string
		if useBrackets {
			suffix = fmt.Sprintf("%s(%d)", separator, counter)
		} else {
			suffix = fmt.Sprintf("%s%d", separator, counter)
		}
		newName := stem + suffix + ext
		newPath := filepath.Join(dir, newName)
		if _, err := os.Stat(newPath); os.IsNotExist(err) {
			return newPath
		}
		counter++
	}
}

// ExecuteRename 执行批量重命名指令
func (a *App) ExecuteRename(items []RenameInstruction, separator string, useBrackets bool) []RenameResult {
	var results []RenameResult

	for _, item := range items {
		originalPath := normalizePath(item.OriginalPath)
		targetName := item.TargetName
		originalName := filepath.Base(originalPath)

		// 检查原始文件是否存在并获取其类型 (文件/目录)
		info, err := os.Stat(originalPath)
		isDir := false
		if err != nil {
			if os.IsNotExist(err) {
				errMsg := "路径不存在"
				results = append(results, RenameResult{
					OriginalPath: originalPath,
					OriginalName: originalName,
					Status:       "error",
					ErrorMessage: &errMsg,
					IsDir:        false,
				})
				continue
			}
		} else {
			isDir = info.IsDir()
		}

		// 目标名字和原文件名一样，跳过
		if originalName == targetName {
			results = append(results, RenameResult{
				OriginalPath: originalPath,
				OriginalName: originalName,
				NewPath:      originalPath,
				NewName:      originalName,
				Status:       "skipped",
				IsDir:        isDir,
			})
			continue
		}

		dir := filepath.Dir(originalPath)
		targetPath := filepath.Join(dir, targetName)

		// 查重，获得防冲突的唯一目标路径
		uniquePath := getUniquePath(targetPath, separator, useBrackets)
		finalNewName := filepath.Base(uniquePath)

		// 执行物理更名
		err = os.Rename(originalPath, uniquePath)
		if err != nil {
			errMsg := fmt.Sprintf("重命名失败: %s", err.Error())
			results = append(results, RenameResult{
				OriginalPath: originalPath,
				OriginalName: originalName,
				Status:       "error",
				ErrorMessage: &errMsg,
				IsDir:        isDir,
			})
		} else {
			results = append(results, RenameResult{
				OriginalPath: originalPath,
				OriginalName: originalName,
				NewPath:      uniquePath,
				NewName:      finalNewName,
				Status:       "success",
				IsDir:        isDir,
			})
		}
	}
	return results
}

// UndoRename 撤销单条重命名
func (a *App) UndoRename(currentPath string, originalPath string) error {
	currentPath = normalizePath(currentPath)
	originalPath = normalizePath(originalPath)
	if _, err := os.Stat(currentPath); os.IsNotExist(err) {
		return fmt.Errorf("当前要撤回的文件已不存在")
	}
	if _, err := os.Stat(originalPath); !os.IsNotExist(err) {
		return fmt.Errorf("原文件名已被占用，请先处理冲突文件")
	}

	return os.Rename(currentPath, originalPath)
}

// ToggleAlwaysOnTop 置顶/取消置顶窗口
func (a *App) ToggleAlwaysOnTop(onTop bool) {
	wailsRuntime.WindowSetAlwaysOnTop(a.ctx, onTop)
}

// RevealInFinder 资源管理器定位
func (a *App) RevealInFinder(path string) error {
	osType := runtime.GOOS
	var cmd *exec.Cmd

	switch osType {
	case "darwin":
		cmd = exec.Command("open", "-R", path)
	case "windows":
		// Windows 反斜杠格式化与 select 语法
		winPath := strings.ReplaceAll(path, "/", "\\")
		cmd = exec.Command("explorer.exe", fmt.Sprintf("/select,\"%s\"", winPath))
	default:
		// Linux 定位父目录
		dir := filepath.Dir(path)
		cmd = exec.Command("xdg-open", dir)
	}

	return cmd.Start()
}
