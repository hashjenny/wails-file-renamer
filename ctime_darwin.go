//go:build darwin
package main

import (
	"os"
	"syscall"
	"time"
)

// getBirthTime retrieves the file birthtime (creation time) on macOS/Darwin
func getBirthTime(path string) time.Time {
	info, err := os.Stat(path)
	if err != nil {
		return time.Now()
	}
	if stat, ok := info.Sys().(*syscall.Stat_t); ok {
		return time.Unix(stat.Birthtimespec.Sec, 0)
	}
	return info.ModTime()
}
