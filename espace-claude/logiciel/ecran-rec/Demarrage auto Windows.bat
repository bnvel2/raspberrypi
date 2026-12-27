@echo off
cd /d "%~dp0"
set CIBLE=%~dp0Lancer ecran-rec.bat
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\ecran-rec.lnk'); $s.TargetPath='%CIBLE%'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.Save()"
echo ecran-rec se lancera (fenetre reduite) a chaque ouverture de session.
echo Pour annuler : supprime ecran-rec dans le dossier shell:startup
pause
