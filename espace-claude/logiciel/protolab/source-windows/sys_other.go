//go:build !windows

package main

// Versions de test (Linux) : pas de fenêtre native, enregistrement dans /tmp.

import (
	"fmt"
	"os"
	"path/filepath"
)

func saveDialog(name string) (string, error) { return filepath.Join(os.TempDir(), name), nil }
func openDialog() (string, error)            { return os.Getenv("PROTOLAB_TEST_OPEN"), nil }
func fatal(msg string)                       { fmt.Fprintln(os.Stderr, msg); os.Exit(1) }
func openWindow(url string) (bool, error)    { fmt.Println(url); return false, nil }
