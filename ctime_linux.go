//go:build !darwin && !windows
package main

import (
	"os"
	"syscall"
	"time"
)

// getBirthTime retrieves the change time (ctime) as a fallback on Linux/Unix systems
func getBirthTime(path string) time.Time {
	info, err := os.Stat(path)
	if err != nil {
		return time.Now()
	}
	if stat, ok := info.Sys().(*syscall.Stat_t); ok {
		return time.Unix(stat.Ctim.Sec, 0)
	}
	return info.ModTime()
}
