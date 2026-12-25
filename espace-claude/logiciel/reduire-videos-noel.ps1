# ============================================================
#  reduire-videos-noel.ps1
#  Réduit la taille des vidéos de Noël : passage en 1280x720 (HD 720p),
#  H.264 qualité CRF 23, 30 images/s max, son AAC 128 kb/s.
#  Les vidéos réduites sont créées dans un sous-dossier "720p".
#  Chaque original converti AVEC SUCCÈS est ensuite envoyé à la Corbeille.
#
#  Utilisation : clic droit sur ce fichier > "Exécuter avec PowerShell"
#  (ou dans PowerShell :  .\reduire-videos-noel.ps1 )
#  Autre dossier :  .\reduire-videos-noel.ps1 -Dossier "C:\Users\famille\Videos\noel"
# ============================================================

param(
    [string]$Dossier = "C:\Users\famille\Videos\Noel2026",   # dossier des vidéos
    [switch]$GarderOriginaux                                   # ajoute -GarderOriginaux pour ne rien supprimer
)
Add-Type -AssemblyName Microsoft.VisualBasic   # pour envoyer les originaux à la Corbeille

# --- 1) Trouver ffmpeg (installé, ou décompressé dans C:\ffmpeg) ---
$ffmpeg = $null
$cmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
if ($cmd) { $ffmpeg = $cmd.Source }
$local = Join-Path $env:USERPROFILE "Downloads\ffmpeg\ffmpeg.exe"
if (-not $ffmpeg -and (Test-Path $local)) { $ffmpeg = $local }
if (-not $ffmpeg) {
    $trouve = Get-ChildItem -Path "C:\ffmpeg" -Filter ffmpeg.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($trouve) { $ffmpeg = $trouve.FullName }
}
if (-not $ffmpeg) {
    Write-Host "ffmpeg introuvable." -ForegroundColor Red
    Write-Host "1) Télécharge 'ffmpeg-release-essentials.zip' sur https://www.gyan.dev/ffmpeg/builds/"
    Write-Host "2) Décompresse-le dans C:\ffmpeg  (le fichier ffmpeg.exe doit se trouver quelque part dans C:\ffmpeg)"
    Write-Host "3) Relance ce script."
    Read-Host "Appuie sur Entrée pour quitter"
    exit
}
Write-Host "ffmpeg utilisé : $ffmpeg" -ForegroundColor DarkGray

# --- 2) Vérifier le dossier ---
if (-not (Test-Path $Dossier)) {
    Write-Host "Dossier introuvable : $Dossier" -ForegroundColor Red
    Read-Host "Appuie sur Entrée pour quitter"
    exit
}

$Sortie = Join-Path $Dossier "720p"
New-Item -ItemType Directory -Force -Path $Sortie | Out-Null

$videos = Get-ChildItem -Path $Dossier -File | Where-Object { $_.Extension -in ".mp4", ".mkv", ".mov", ".avi" }

if (-not $videos) {
    Write-Host "Aucune vidéo trouvée dans $Dossier" -ForegroundColor Red
    Read-Host "Appuie sur Entrée pour quitter"
    exit
}

Write-Host "$($videos.Count) vidéo(s) à réduire dans $Dossier" -ForegroundColor Cyan
Write-Host ""

$n = 0
foreach ($v in $videos) {
    $n++
    $dest = Join-Path $Sortie ($v.BaseName + "_720p.mp4")
    if (Test-Path $dest) {
        Write-Host "[$n/$($videos.Count)] Déjà fait : $($v.Name)" -ForegroundColor DarkGray
        continue
    }
    $tailleAvant = [math]::Round($v.Length / 1MB)
    Write-Host "[$n/$($videos.Count)] $($v.Name)  ($tailleAvant Mo) ..." -ForegroundColor White

    # 1280 px de large max (hauteur calculée automatiquement, jamais d'agrandissement)
    & $ffmpeg -hide_banner -loglevel error -stats -y -i "$($v.FullName)" `
        -vf "scale='min(1280,iw)':-2" -r 30 `
        -c:v libx264 -preset medium -crf 23 -pix_fmt yuv420p `
        -c:a aac -b:a 128k -movflags +faststart `
        "$dest"

    $ok = ($LASTEXITCODE -eq 0) -and (Test-Path $dest) -and ((Get-Item $dest).Length -gt 1MB)
    if ($ok) {
        $tailleApres = [math]::Round((Get-Item $dest).Length / 1MB)
        Write-Host "      -> $tailleApres Mo" -ForegroundColor Green
        if (-not $GarderOriginaux) {
            # Original envoyé à la Corbeille (récupérable), seulement si la conversion a réussi
            [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($v.FullName, 'OnlyErrorDialogs', 'SendToRecycleBin')
            Write-Host "      -> original envoyé à la Corbeille" -ForegroundColor DarkGray
        }
    } else {
        Write-Host "      -> ECHEC : l'original est conservé" -ForegroundColor Red
        if (Test-Path $dest) { Remove-Item $dest -Force }
    }
}

Write-Host ""
Write-Host "Terminé. Vidéos réduites dans : $Sortie" -ForegroundColor Cyan
Write-Host "Les originaux convertis avec succès sont dans la Corbeille : vide-la quand tu as vérifié les vidéos."
Read-Host "Appuie sur Entrée pour quitter"
