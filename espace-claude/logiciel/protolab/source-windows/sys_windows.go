//go:build windows

package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unicode/utf16"
	"unsafe"
)

var (
	comdlg32                 = syscall.NewLazyDLL("comdlg32.dll")
	procGetSaveFileNameW     = comdlg32.NewProc("GetSaveFileNameW")
	procGetOpenFileNameW     = comdlg32.NewProc("GetOpenFileNameW")
	procCommDlgExtendedError = comdlg32.NewProc("CommDlgExtendedError")
	user32                   = syscall.NewLazyDLL("user32.dll")
	procMessageBoxW          = user32.NewProc("MessageBoxW")
	procGetForegroundWindow  = user32.NewProc("GetForegroundWindow")
	ole32                    = syscall.NewLazyDLL("ole32.dll")
	procCoInitializeEx       = ole32.NewProc("CoInitializeEx")
	procCoUninitialize       = ole32.NewProc("CoUninitialize")
)

// structure OPENFILENAMEW (disposition 64 bits identique au C)
type openFileNameW struct {
	lStructSize       uint32
	hwndOwner         uintptr
	hInstance         uintptr
	lpstrFilter       *uint16
	lpstrCustomFilter *uint16
	nMaxCustFilter    uint32
	nFilterIndex      uint32
	lpstrFile         *uint16
	nMaxFile          uint32
	lpstrFileTitle    *uint16
	nMaxFileTitle     uint32
	lpstrInitialDir   *uint16
	lpstrTitle        *uint16
	flags             uint32
	nFileOffset       uint16
	nFileExtension    uint16
	lpstrDefExt       *uint16
	lCustData         uintptr
	lpfnHook          uintptr
	lpTemplateName    *uint16
	pvReserved        uintptr
	dwReserved        uint32
	flagsEx           uint32
}

const (
	ofnOverwritePrompt = 0x00000002
	ofnNoChangeDir     = 0x00000008
	ofnPathMustExist   = 0x00000800
	ofnFileMustExist   = 0x00001000
	ofnExplorer        = 0x00080000
	ofnEnableSizing    = 0x00800000
)

// chaîne UTF-16 pouvant contenir des NUL (filtres)
func u16(s string) []uint16 { return utf16.Encode([]rune(s + "\x00")) }

func filterFor(name string) (filter string, ext string) {
	e := strings.ToLower(strings.TrimPrefix(filepath.Ext(name), "."))
	labels := map[string]string{
		"protolab": "Projet ProtoLab", "png": "Image PNG", "svg": "Image SVG", "csv": "Tableau CSV",
		"txt": "Fichier texte", "cir": "Netlist SPICE", "zip": "Archive ZIP (Gerber)",
	}
	l, ok := labels[e]
	if !ok || e == "" {
		return "Tous les fichiers\x00*.*\x00", ""
	}
	return l + " (*." + e + ")\x00*." + e + "\x00Tous les fichiers\x00*.*\x00", e
}

func runDialog(save bool, name string) (string, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	procCoInitializeEx.Call(0, 2) // COINIT_APARTMENTTHREADED
	defer procCoUninitialize.Call()

	buf := make([]uint16, 32768)
	if save {
		copy(buf, utf16.Encode([]rune(name)))
	}
	var filter, ext string
	title := "Ouvrir un projet ProtoLab"
	if save {
		filter, ext = filterFor(name)
		title = "Enregistrer"
	} else {
		filter, ext = "Projet ProtoLab (*.protolab)\x00*.protolab;*.json\x00Tous les fichiers\x00*.*\x00", "protolab"
	}
	f, t, dir, de := u16(filter), u16(title), u16(defaultDir()), u16(ext)
	hwnd, _, _ := procGetForegroundWindow.Call()
	ofn := openFileNameW{
		hwndOwner:       hwnd,
		lpstrFilter:     &f[0],
		nFilterIndex:    1,
		lpstrFile:       &buf[0],
		nMaxFile:        uint32(len(buf)),
		lpstrInitialDir: &dir[0],
		lpstrTitle:      &t[0],
		flags:           ofnExplorer | ofnNoChangeDir | ofnPathMustExist | ofnEnableSizing,
	}
	if ext != "" {
		ofn.lpstrDefExt = &de[0]
	}
	ofn.lStructSize = uint32(unsafe.Sizeof(ofn))
	var r uintptr
	if save {
		ofn.flags |= ofnOverwritePrompt
		r, _, _ = procGetSaveFileNameW.Call(uintptr(unsafe.Pointer(&ofn)))
	} else {
		ofn.flags |= ofnFileMustExist
		r, _, _ = procGetOpenFileNameW.Call(uintptr(unsafe.Pointer(&ofn)))
	}
	if r == 0 {
		if code, _, _ := procCommDlgExtendedError.Call(); code != 0 {
			return "", errors.New("la fenêtre de fichier de Windows a renvoyé une erreur")
		}
		return "", nil // annulé par l'utilisateur
	}
	return syscall.UTF16ToString(buf), nil
}

func saveDialog(name string) (string, error) { return runDialog(true, name) }
func openDialog() (string, error)            { return runDialog(false, "") }

func fatal(msg string) {
	t, _ := syscall.UTF16PtrFromString("ProtoLab")
	m, _ := syscall.UTF16PtrFromString(msg)
	procMessageBoxW.Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x10) // MB_ICONERROR
	os.Exit(1)
}

// Recherche de Microsoft Edge (intégré à Windows 10 et 11), sinon Chrome / Brave.
func findBrowser() string {
	var cands []string
	for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		base := os.Getenv(env)
		if base == "" {
			continue
		}
		cands = append(cands,
			filepath.Join(base, "Microsoft", "Edge", "Application", "msedge.exe"),
			filepath.Join(base, "Google", "Chrome", "Application", "chrome.exe"),
			filepath.Join(base, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"))
	}
	for _, c := range cands {
		if st, err := os.Stat(c); err == nil && !st.IsDir() {
			return c
		}
	}
	return ""
}

// Ouvre l'interface dans une fenêtre d'application dédiée.
// Renvoie waited=true si l'appel a attendu la fermeture du navigateur.
func openWindow(url string) (bool, error) {
	br := findBrowser()
	if br == "" {
		// dernier recours : navigateur par défaut
		return false, exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	}
	profile := filepath.Join(os.Getenv("LOCALAPPDATA"), "ProtoLab", "Navigateur")
	os.MkdirAll(profile, 0o755)
	cmd := exec.Command(br,
		"--app="+url,
		"--user-data-dir="+profile,
		"--no-first-run", "--no-default-browser-check", "--disable-background-mode",
		"--disable-background-timer-throttling", "--disable-renderer-backgrounding",
		"--disable-features=Translate,msEdgeShopping,msEdgeCollections",
		"--window-size=1440,900")
	if err := cmd.Start(); err != nil {
		return false, err
	}
	cmd.Wait()
	return true, nil
}
