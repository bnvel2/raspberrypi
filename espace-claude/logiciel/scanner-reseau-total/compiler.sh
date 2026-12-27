#!/bin/bash
# Recompile le logiciel (paquets mono-mcs et mono-devel nécessaires). Le même .exe sert sous Windows et sous Linux :
# on compile avec les références .NET 4.5, pour n'utiliser que des fonctions présentes sous Windows.
cd "$(dirname "$0")" || exit 1
R=/usr/lib/mono/4.5-api
mcs -target:winexe -optimize+ -nostdlib -noconfig -lib:$R -out:ScannerReseauTotal.exe -win32icon:icone.ico -resource:oui.txt \
  -r:$R/mscorlib.dll,$R/System.dll,$R/System.Core.dll,$R/System.Drawing.dll,$R/System.Windows.Forms.dll App.cs Impression.cs Largeurs.cs
