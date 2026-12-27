@echo off
title Verification de ecran-rec
cd /d "%~dp0"
chcp 65001 >nul
echo ==========================================
echo   ecran-rec (Windows) - verification
echo ==========================================
echo Tout est deja dans le dossier lib_windows : pas besoin d'Internet.
set PY=
where py >nul 2>nul && set PY=py
if not defined PY (
  where python >nul 2>nul && set PY=python
)
if not defined PY (
  echo Python est absent : installe-le depuis https://www.python.org
  pause
  exit /b
)
%PY% -c "import sys,os;sys.path.insert(0,'lib_windows');import pynput,imageio_ffmpeg;print('Python :',sys.executable);print('Modules OK, ffmpeg :',os.path.basename(imageio_ffmpeg.get_ffmpeg_exe()))"
echo.
echo Double-clique maintenant sur "Lancer ecran-rec.bat".
pause
