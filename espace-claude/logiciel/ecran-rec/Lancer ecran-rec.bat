@echo off
cd /d "%~dp0"
chcp 65001 >nul
title ecran-rec  -  Ctrl+Alt+R demarrer / Ctrl+Alt+S arreter / Ctrl+Alt+Q quitter
set PY=
where py >nul 2>nul && set PY=py
if not defined PY set PY=python
%PY% ecran_rec.py
if errorlevel 1 pause
