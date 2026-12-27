#!/bin/bash
# Recompile le logiciel (paquet mono-mcs nécessaire)
cd "$(dirname "$0")" && mcs -target:winexe -optimize+ -out:ScannerReseauTotal.exe -win32icon:icone.ico -resource:oui.txt -r:System.Windows.Forms.dll,System.Drawing.dll,System.Core.dll App.cs Impression.cs Largeurs.cs
