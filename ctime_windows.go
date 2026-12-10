//go:build windows
package main

import (
	"os"
	"syscall"
	"time"
)

// getBirthTime retrieves the file creation time on Windows
func getBirthTime(path string) time.Time {
	info, err := os.Stat(path)
	if err != nil {
		return time.Now()
	}
	if stat, ok := info.Sys().(*syscall.Win32FileAttributeData); ok {
		return time.Unix(0, stat.CreationTime.Nanoseconds())
	}
	return info.ModTime()
}
