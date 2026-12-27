@echo off
cd /d "%~dp0"
chcp 65001 >nul
set PY=
where py >nul 2>nul && set PY=py
if not defined PY set PY=python
%PY% ecran_rec.py --lister-sons
pause
