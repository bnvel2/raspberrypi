// ProtoLab pour Windows — atelier d'électronique (plaque d'essai, schéma, PCB, simulation).
//
// L'exécutable contient l'application complète (interface, bibliothèque de
// composants, simulateur). Il démarre un petit serveur local, accessible
// uniquement depuis ce PC (127.0.0.1) et protégé par un jeton aléatoire, puis
// ouvre l'interface dans Microsoft Edge en mode application (fenêtre dédiée,
// sans onglets ni barre d'adresse). Edge est intégré à Windows 10 et 11.
// Écrit uniquement avec la bibliothèque standard de Go.
package main

import (
	"crypto/rand"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

//go:embed web/protolab.html
var appHTML []byte

const version = "3.0.0"

var (
	token     string
	lastPing  time.Time
	pingMu    sync.Mutex
	firstPing = make(chan struct{})
	pingOnce  sync.Once
	initial   map[string]string
	dialogMu  sync.Mutex
)

func main() {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		fatal("Impossible de générer le jeton de sécurité : " + err.Error())
	}
	token = hex.EncodeToString(b)

	// fichier passé en argument (double-clic sur un .protolab, glisser-déposer sur l'exe)
	initial = map[string]string{}
	if len(os.Args) > 1 {
		p := os.Args[1]
		if data, err := os.ReadFile(p); err == nil {
			initial = map[string]string{"path": p, "name": filepath.Base(p), "text": string(data)}
		}
	}

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fatal("Impossible d'ouvrir le serveur local : " + err.Error())
	}
	port := ln.Addr().(*net.TCPAddr).Port

	mux := http.NewServeMux()
	mux.HandleFunc("/", handleIndex)
	mux.HandleFunc("/api/ping", guard(handlePing))
	mux.HandleFunc("/api/initial", guard(handleInitial))
	mux.HandleFunc("/api/save", guard(handleSave))
	mux.HandleFunc("/api/open", guard(handleOpen))
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	go srv.Serve(ln)

	url := fmt.Sprintf("http://127.0.0.1:%d/?token=%s", port, token)
	if os.Getenv("PROTOLAB_NOBROWSER") != "" {
		fmt.Println(url)
	} else {
		go func() {
			start := time.Now()
			waited, err := openWindow(url)
			if err != nil {
				fatal("Impossible d'ouvrir la fenêtre de ProtoLab : " + err.Error())
			}
			// la fenêtre a été fermée après utilisation : on quitte aussi
			if waited && time.Since(start) > 8*time.Second {
				dialogMu.Lock()
				os.Exit(0)
			}
		}()
	}
	watchdog()
}

// Le serveur s'arrête quand la fenêtre ne donne plus signe de vie.
func watchdog() {
	select {
	case <-firstPing:
	case <-time.After(90 * time.Second):
		return
	}
	for {
		time.Sleep(2 * time.Second)
		pingMu.Lock()
		idle := time.Since(lastPing)
		pingMu.Unlock()
		dialogMu.Lock() // pas d'arrêt pendant qu'une fenêtre Ouvrir/Enregistrer est affichée
		dialogMu.Unlock()
		if idle > 25*time.Second {
			return
		}
	}
}

func guard(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Token") != token {
			http.Error(w, `{"error":"accès refusé"}`, http.StatusForbidden)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		h(w, r)
	}
}

func handleIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" || r.URL.Query().Get("token") != token {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Write(appHTML)
}

func handlePing(w http.ResponseWriter, r *http.Request) {
	pingMu.Lock()
	lastPing = time.Now()
	pingMu.Unlock()
	pingOnce.Do(func() { close(firstPing) })
	w.Write([]byte(`{"ok":true,"version":"` + version + `"}`))
}

func handleInitial(w http.ResponseWriter, r *http.Request) {
	json.NewEncoder(w).Encode(initial)
	initial = map[string]string{}
}

func reply(w http.ResponseWriter, v any) { json.NewEncoder(w).Encode(v) }
func replyErr(w http.ResponseWriter, msg string) {
	w.WriteHeader(http.StatusInternalServerError)
	reply(w, map[string]string{"error": msg})
}

type saveReq struct {
	Name    string `json:"name"`
	B64     string `json:"b64"`
	Project bool   `json:"project"`
	Path    string `json:"path"`
}

func handleSave(w http.ResponseWriter, r *http.Request) {
	var req saveReq
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 200<<20)).Decode(&req); err != nil {
		replyErr(w, "requête invalide")
		return
	}
	data, err := base64.StdEncoding.DecodeString(req.B64)
	if err != nil {
		replyErr(w, "données invalides")
		return
	}
	path := req.Path
	if path == "" || !req.Project || !strings.HasSuffix(strings.ToLower(path), ".protolab") {
		dialogMu.Lock()
		path, err = saveDialog(sanitize(req.Name))
		dialogMu.Unlock()
		touch()
		if err != nil {
			replyErr(w, err.Error())
			return
		}
		if path == "" { // annulé
			reply(w, map[string]string{})
			return
		}
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		replyErr(w, "écriture impossible : "+err.Error())
		return
	}
	reply(w, map[string]string{"path": path})
}

func handleOpen(w http.ResponseWriter, r *http.Request) {
	dialogMu.Lock()
	path, err := openDialog()
	dialogMu.Unlock()
	touch()
	if err != nil {
		replyErr(w, err.Error())
		return
	}
	if path == "" {
		reply(w, map[string]string{})
		return
	}
	data, err := os.ReadFile(path)
	if err != nil {
		replyErr(w, "lecture impossible : "+err.Error())
		return
	}
	reply(w, map[string]string{"path": path, "name": filepath.Base(path), "text": string(data)})
}

func touch() { pingMu.Lock(); lastPing = time.Now(); pingMu.Unlock() }

func sanitize(name string) string {
	name = filepath.Base(name)
	repl := strings.NewReplacer(`\`, "", "/", "", ":", "", "*", "", "?", "", `"`, "", "<", "", ">", "", "|", "")
	name = strings.TrimSpace(repl.Replace(name))
	if name == "" || name == "." {
		name = "projet.protolab"
	}
	return name
}

// dossier par défaut : Documents\ProtoLab
func defaultDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	d := filepath.Join(home, "Documents", "ProtoLab")
	if os.MkdirAll(d, 0o755) != nil {
		return filepath.Join(home, "Documents")
	}
	return d
}
