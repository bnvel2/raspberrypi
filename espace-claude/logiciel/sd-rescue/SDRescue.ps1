#Requires -Version 5.1
<#
    SD Rescue — Formatage bas niveau et réparation de cartes SD sous Windows
    -------------------------------------------------------------------------
    • Effacement intégral secteur par secteur (0x00 ou 0xFF)
    • Test intégral écriture/relecture (secteurs défectueux, fausse capacité)
    • Diagnostic en lecture seule (non destructif)
    • Partitionnement MBR aligné sur 4 Mo et système de fichiers selon la norme SD
      (FAT16 ≤ 2 Go, FAT32 ≤ 32 Go, exFAT au-delà)
    • Suppression de la protection en écriture logicielle
    Nécessite les droits administrateur (élévation automatique).
#>

$ErrorActionPreference = 'Stop'

# ------------------------------------------------------------------ Élévation
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList @(
        '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$PSCommandPath`"")
    exit
}

Add-Type -AssemblyName System.Windows.Forms, System.Drawing, Microsoft.VisualBasic
[System.Windows.Forms.Application]::EnableVisualStyles()

# ------------------------------------------------------------------ Moteur C#
$csharp = @'
using System;
using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

// Accès brut (secteur par secteur) à un disque physique Windows : \\.\PhysicalDriveN
public class SdJob
{
    const uint GENERIC_READ = 0x80000000, GENERIC_WRITE = 0x40000000;
    const uint FILE_SHARE_READ = 1, FILE_SHARE_WRITE = 2, OPEN_EXISTING = 3;
    const uint FILE_FLAG_NO_BUFFERING = 0x20000000, FILE_FLAG_WRITE_THROUGH = 0x80000000;
    const uint IOCTL_DISK_GET_LENGTH_INFO = 0x0007405C;
    const uint IOCTL_DISK_GET_DRIVE_GEOMETRY = 0x00070000;
    const uint MEM_COMMIT = 0x1000, MEM_RESERVE = 0x2000, MEM_RELEASE = 0x8000, PAGE_READWRITE = 4;

    public const int ChunkSize = 4 * 1024 * 1024;   // blocs de 4 Mo
    const int SubSize = 64 * 1024;                  // ré-essai par blocs de 64 Ko en cas d'erreur
    const int MaxConsecutive = 8;                   // blocs de 4 Mo illisibles d'affilée avant arrêt
    const int MaxLoggedErrors = 60;

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(SafeFileHandle h, uint code, IntPtr inBuf, int inSize, byte[] outBuf, int outSize, out int returned, IntPtr ov);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetFilePointerEx(SafeFileHandle h, long dist, out long newPos, uint method);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool WriteFile(SafeFileHandle h, IntPtr buf, int n, out int done, IntPtr ov);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool ReadFile(SafeFileHandle h, IntPtr buf, int n, out int done, IntPtr ov);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool FlushFileBuffers(SafeFileHandle h);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr VirtualAlloc(IntPtr addr, UIntPtr size, uint type, uint protect);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool VirtualFree(IntPtr addr, UIntPtr size, uint type);

    // ---- État lu par l'interface ----
    public volatile bool Cancel;
    public volatile string Status = "";
    long _done, _total;
    public long Done { get { return Interlocked.Read(ref _done); } }
    public long Total { get { return Interlocked.Read(ref _total); } }
    public double SpeedMBs;
    public double EtaSeconds = -1;
    public long DiskSize;
    public int SectorSize = 512;
    public long BadBytes, ReadErrors, WriteErrors, MismatchSectors, AliasedSectors;
    public long FirstBad = -1;
    public long VerifiedLimit = -1;
    public bool FakeDetected;
    public long RealCapacity = -1;
    public bool Aborted, Cancelled;
    public ConcurrentQueue<string> Messages = new ConcurrentQueue<string>();

    Stopwatch _sw;
    int _logged;

    void Msg(string s) { Messages.Enqueue(s); }
    void ErrMsg(string s)
    {
        _logged++;
        if (_logged <= MaxLoggedErrors) Msg(s);
        else if (_logged == MaxLoggedErrors + 1) Msg("  (autres erreurs non détaillées…)");
    }

    static string Mo(long b) { return (b / 1048576.0).ToString("N1") + " Mo"; }
    static string LastErr() { return new Win32Exception(Marshal.GetLastWin32Error()).Message; }

    // ---------- Ouverture / géométrie ----------
    static SafeFileHandle Open(int disk, bool write)
    {
        uint acc = GENERIC_READ | (write ? GENERIC_WRITE : 0u);
        SafeFileHandle h = CreateFile(@"\\.\PhysicalDrive" + disk, acc, FILE_SHARE_READ | FILE_SHARE_WRITE,
                                      IntPtr.Zero, OPEN_EXISTING, FILE_FLAG_NO_BUFFERING | FILE_FLAG_WRITE_THROUGH, IntPtr.Zero);
        if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error(), "Ouverture du disque " + disk + " impossible");
        return h;
    }

    void ReadGeometry(SafeFileHandle h)
    {
        byte[] len = new byte[8];
        int ret;
        if (!DeviceIoControl(h, IOCTL_DISK_GET_LENGTH_INFO, IntPtr.Zero, 0, len, 8, out ret, IntPtr.Zero))
            throw new Win32Exception(Marshal.GetLastWin32Error(), "Lecture de la capacité impossible");
        DiskSize = BitConverter.ToInt64(len, 0);
        byte[] geo = new byte[24];
        if (DeviceIoControl(h, IOCTL_DISK_GET_DRIVE_GEOMETRY, IntPtr.Zero, 0, geo, 24, out ret, IntPtr.Zero))
        {
            int bps = BitConverter.ToInt32(geo, 20);
            if (bps >= 512 && bps <= 4096) SectorSize = bps;
        }
        if (DiskSize <= 0) throw new Exception("Capacité nulle : aucune carte dans le lecteur ?");
        Msg("Capacité brute : " + DiskSize.ToString("N0") + " octets, secteurs de " + SectorSize + " octets.");
    }

    public static long[] GetGeometry(int disk)
    {
        SdJob j = new SdJob();
        using (SafeFileHandle h = Open(disk, false)) { j.ReadGeometry(h); }
        return new long[] { j.DiskSize, j.SectorSize };
    }

    // ---------- Mémoire alignée (obligatoire avec NO_BUFFERING) ----------
    static IntPtr Alloc(int size)
    {
        IntPtr p = VirtualAlloc(IntPtr.Zero, new UIntPtr((uint)size), MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        if (p == IntPtr.Zero) throw new OutOfMemoryException("VirtualAlloc");
        return p;
    }
    static void Free(IntPtr p) { if (p != IntPtr.Zero) VirtualFree(p, UIntPtr.Zero, MEM_RELEASE); }
    static IntPtr Add(IntPtr p, int delta) { return new IntPtr(p.ToInt64() + delta); }

    // ---------- E/S élémentaires ----------
    static bool WriteAt(SafeFileHandle h, IntPtr buf, long off, int len)
    {
        long np; int n;
        if (!SetFilePointerEx(h, off, out np, 0)) return false;
        return WriteFile(h, buf, len, out n, IntPtr.Zero) && n == len;
    }
    static bool ReadAt(SafeFileHandle h, IntPtr buf, long off, int len)
    {
        long np; int n;
        if (!SetFilePointerEx(h, off, out np, 0)) return false;
        return ReadFile(h, buf, len, out n, IntPtr.Zero) && n == len;
    }

    // Écrit un bloc ; en cas d'échec ré-essaie par 64 Ko. Renvoie le nombre d'octets en échec.
    long WriteChunk(SafeFileHandle h, IntPtr buf, long off, int len)
    {
        if (WriteAt(h, buf, off, len)) return 0;
        string e = LastErr();
        long bad = 0;
        for (int s = 0; s < len; s += SubSize)
        {
            int l = Math.Min(SubSize, len - s);
            if (!WriteAt(h, Add(buf, s), off + s, l)) { bad += l; MarkBad(off + s); }
        }
        if (bad > 0) { WriteErrors++; ErrMsg("  Écriture impossible à " + Mo(off) + " (" + bad / 1024 + " Ko) : " + e); }
        return bad;
    }

    // Lit un bloc ; en cas d'échec ré-essaie par 64 Ko. okMap[i] = false si le sous-bloc i est illisible.
    long ReadChunk(SafeFileHandle h, IntPtr buf, long off, int len, bool[] okMap)
    {
        for (int i = 0; i < okMap.Length; i++) okMap[i] = true;
        if (ReadAt(h, buf, off, len)) return 0;
        string e = LastErr();
        long bad = 0;
        for (int s = 0, i = 0; s < len; s += SubSize, i++)
        {
            int l = Math.Min(SubSize, len - s);
            if (!ReadAt(h, Add(buf, s), off + s, l)) { bad += l; okMap[i] = false; MarkBad(off + s); }
        }
        if (bad > 0) { ReadErrors++; ErrMsg("  Lecture impossible à " + Mo(off) + " (" + bad / 1024 + " Ko) : " + e); }
        return bad;
    }

    void MarkBad(long off) { if (FirstBad < 0 || off < FirstBad) FirstBad = off; }

    // ---------- Progression ----------
    void StartProgress(long total) { Interlocked.Exchange(ref _total, total); Interlocked.Exchange(ref _done, 0); _sw = Stopwatch.StartNew(); }
    void Advance(long n)
    {
        long d = Interlocked.Add(ref _done, n);
        double s = _sw.Elapsed.TotalSeconds;
        if (s > 0.5)
        {
            SpeedMBs = d / 1048576.0 / s;
            EtaSeconds = SpeedMBs > 0 ? (Total - d) / 1048576.0 / SpeedMBs : -1;
        }
    }
    bool CheckCancel()
    {
        if (Cancel) { Cancelled = true; Aborted = true; Msg("Opération annulée."); return true; }
        return false;
    }

    // =====================================================================
    // 1) Effacement intégral : remplit chaque secteur avec un octet (0x00 ou 0xFF)
    // =====================================================================
    public void Wipe(int disk, byte fill)
    {
        using (SafeFileHandle h = Open(disk, true))
        {
            ReadGeometry(h);
            StartProgress(DiskSize);
            IntPtr buf = Alloc(ChunkSize);
            try
            {
                if (fill != 0)
                {
                    byte[] tmp = new byte[ChunkSize];
                    for (int i = 0; i < tmp.Length; i++) tmp[i] = fill;
                    Marshal.Copy(tmp, 0, buf, ChunkSize);
                }
                Status = "Effacement (0x" + fill.ToString("X2") + ")";
                int consecutive = 0;
                long off = 0;
                for (; off < DiskSize; off += ChunkSize)
                {
                    if (CheckCancel()) break;
                    int len = (int)Math.Min(ChunkSize, DiskSize - off);
                    long bad = WriteChunk(h, buf, off, len);
                    BadBytes += bad;
                    if (bad == len) consecutive++; else consecutive = 0;
                    if (consecutive >= MaxConsecutive)
                    {
                        Msg("Zone inaccessible à partir de " + Mo(off - (long)(MaxConsecutive - 1) * ChunkSize) + " : arrêt de l'effacement.");
                        Aborted = true;
                        BadBytes += DiskSize - (off + len);
                        break;
                    }
                    Advance(len);
                }
                FlushFileBuffers(h);
                Conclude(DiskSize);
            }
            finally { Free(buf); }
        }
    }

    // =====================================================================
    // 2) Diagnostic en lecture seule (aucune écriture)
    // =====================================================================
    public void Scan(int disk)
    {
        using (SafeFileHandle h = Open(disk, false))
        {
            ReadGeometry(h);
            StartProgress(DiskSize);
            IntPtr buf = Alloc(ChunkSize);
            bool[] okMap = new bool[ChunkSize / SubSize];
            try
            {
                Status = "Lecture de surface";
                int consecutive = 0;
                for (long off = 0; off < DiskSize; off += ChunkSize)
                {
                    if (CheckCancel()) break;
                    int len = (int)Math.Min(ChunkSize, DiskSize - off);
                    long bad = ReadChunk(h, buf, off, len, okMap);
                    BadBytes += bad;
                    if (bad == len) consecutive++; else consecutive = 0;
                    if (consecutive >= MaxConsecutive * 2)
                    {
                        Msg("Zone illisible à partir de " + Mo(off - (long)(MaxConsecutive * 2 - 1) * ChunkSize) + " : arrêt du diagnostic.");
                        Aborted = true;
                        BadBytes += DiskSize - (off + len);
                        break;
                    }
                    Advance(len);
                }
                Conclude(DiskSize);
            }
            finally { Free(buf); }
        }
    }

    // =====================================================================
    // 3) Test intégral destructif : écrit un motif unique dans chaque secteur
    //    (contenant sa propre adresse) puis relit et compare. Détecte :
    //    secteurs défectueux, erreurs silencieuses, fausse capacité (repliement).
    // =====================================================================
    static ulong Mix(ulong z)
    {
        z += 0x9E3779B97F4A7C15UL;
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
        return z ^ (z >> 31);
    }
    static void PutLong(byte[] b, int p, ulong v)
    {
        b[p] = (byte)v; b[p + 1] = (byte)(v >> 8); b[p + 2] = (byte)(v >> 16); b[p + 3] = (byte)(v >> 24);
        b[p + 4] = (byte)(v >> 32); b[p + 5] = (byte)(v >> 40); b[p + 6] = (byte)(v >> 48); b[p + 7] = (byte)(v >> 56);
    }
    static ulong GetLong(byte[] b, int p) { return BitConverter.ToUInt64(b, p); }

    static void FillSector(byte[] b, int pos, long secOff, ulong seed)
    {
        PutLong(b, pos, (ulong)secOff);
        ulong x = Mix(seed ^ (ulong)secOff);
        if (x == 0) x = 1;
        for (int i = 8; i < 512; i += 8)
        {
            x ^= x << 13; x ^= x >> 7; x ^= x << 17;
            PutLong(b, pos + i, x);
        }
        if (secOff == 0) { b[pos + 510] = 0; b[pos + 511] = 0; } // jamais de signature MBR 55AA
    }
    static void FillChunk(byte[] b, long off, int len, ulong seed)
    {
        for (int s = 0; s < len; s += 512) FillSector(b, s, off + s, seed);
    }
    static bool SectorEquals(byte[] a, int pa, byte[] b, int pb)
    {
        for (int i = 0; i < 512; i++) if (a[pa + i] != b[pb + i]) return false;
        return true;
    }

    public void Test(int disk)
    {
        ulong seed = Mix((ulong)DateTime.UtcNow.Ticks);
        using (SafeFileHandle h = Open(disk, true))
        {
            ReadGeometry(h);
            StartProgress(DiskSize * 2);
            IntPtr buf = Alloc(ChunkSize);
            byte[] pat = new byte[ChunkSize];
            byte[] rd = new byte[ChunkSize];
            byte[] one = new byte[512];
            bool[] okMap = new bool[ChunkSize / SubSize];
            try
            {
                // ---- Passe 1 : écriture ----
                Status = "Test 1/2 : écriture du motif";
                long writtenEnd = DiskSize;
                int consecutive = 0;
                for (long off = 0; off < DiskSize; off += ChunkSize)
                {
                    if (CheckCancel()) return;
                    int len = (int)Math.Min(ChunkSize, DiskSize - off);
                    FillChunk(pat, off, len, seed);
                    Marshal.Copy(pat, 0, buf, len);
                    long bad = WriteChunk(h, buf, off, len);
                    if (bad == len) consecutive++; else consecutive = 0;
                    if (consecutive >= MaxConsecutive)
                    {
                        writtenEnd = off - (long)(MaxConsecutive - 1) * ChunkSize;
                        Msg("Écriture impossible à partir de " + Mo(writtenEnd) + " : fin de la passe d'écriture.");
                        Advance(DiskSize - off);
                        break;
                    }
                    Advance(len);
                }
                FlushFileBuffers(h);
                if (writtenEnd < DiskSize) { MarkBad(writtenEnd); }

                // ---- Passe 2 : relecture et comparaison ----
                Status = "Test 2/2 : relecture et vérification";
                consecutive = 0;
                long off2 = 0;
                for (; off2 < writtenEnd; off2 += ChunkSize)
                {
                    if (CheckCancel()) return;
                    int len = (int)Math.Min(ChunkSize, writtenEnd - off2);
                    long unread = ReadChunk(h, buf, off2, len, okMap);
                    long badChunk = unread;
                    Marshal.Copy(buf, rd, 0, len);
                    FillChunk(pat, off2, len, seed);
                    long mism = 0;
                    for (int s = 0; s < len; s += 512)
                    {
                        if (!okMap[s / SubSize]) continue;
                        if (SectorEquals(rd, s, pat, s)) continue;
                        mism++;
                        badChunk += 512;
                        MarkBad(off2 + s);
                        ulong emb = GetLong(rd, s);
                        if (emb != (ulong)(off2 + s) && emb < (ulong)DiskSize && emb % 512 == 0)
                        {
                            FillSector(one, 0, (long)emb, seed);
                            if (SectorEquals(rd, s, one, 0)) AliasedSectors++;
                        }
                    }
                    if (mism > 0)
                    {
                        MismatchSectors += mism;
                        ErrMsg("  Données corrompues à " + Mo(off2) + " : " + mism + " secteur(s) différent(s) de ce qui a été écrit.");
                    }
                    BadBytes += badChunk;
                    if (badChunk >= len) consecutive++; else consecutive = 0;
                    if (consecutive >= MaxConsecutive * 4)
                    {
                        long from = off2 - (long)(MaxConsecutive * 4 - 1) * ChunkSize;
                        Msg("Plus aucune donnée valide à partir de " + Mo(from) + " : fin de la vérification.");
                        BadBytes += writtenEnd - (off2 + len);
                        Advance(writtenEnd - off2);
                        off2 = writtenEnd;
                        break;
                    }
                    Advance(len);
                }
                BadBytes += DiskSize - writtenEnd;
                VerifiedLimit = writtenEnd;
                Conclude(DiskSize);
            }
            finally { Free(buf); }
        }
    }

    // Verdict : si presque tout ce qui suit le premier défaut est mauvais,
    // la carte n'a probablement pas la capacité annoncée (contrefaçon) ou
    // la fin de la mémoire est morte : on estime la capacité réellement utilisable.
    void Conclude(long size)
    {
        if (Cancelled) return;
        if (FirstBad < 0 || BadBytes == 0)
        {
            Msg("Résultat : aucune erreur détectée sur " + Mo(size) + ".");
            return;
        }
        double tail = size - FirstBad;
        double ratio = tail > 0 ? BadBytes / tail : 0;
        Msg("Résultat : " + Mo(BadBytes) + " en erreur, premier défaut à " + Mo(FirstBad) + ".");
        if (AliasedSectors > 0)
            Msg("  " + AliasedSectors + " secteur(s) renvoient les données d'une autre adresse : signature typique d'une carte à capacité falsifiée.");
        if (FirstBad > 64L * 1048576 && (ratio >= 0.9 || AliasedSectors > 1000))
        {
            FakeDetected = true;
            RealCapacity = (FirstBad / 1048576) * 1048576;
            Msg("  Capacité réellement utilisable estimée : " + Mo(RealCapacity) + " sur " + Mo(size) + " annoncés.");
        }
    }
}
'@
if (-not ('SdJob' -as [type])) { Add-Type -TypeDefinition $csharp -Language CSharp }

$AppName = 'SD Rescue'
$AppVersion = '1.0'

# ------------------------------------------------------------------ Utilitaires
function Format-Size([double]$b) {
    if ($b -ge 1TB) { return ('{0:N2} To' -f ($b / 1TB)) }
    if ($b -ge 1GB) { return ('{0:N2} Go' -f ($b / 1GB)) }
    return ('{0:N0} Mo' -f ($b / 1MB))
}

function Get-SdClass([double]$size) {
    if ($size -le 2.2e9) { 'SDSC (≤ 2 Go)' }
    elseif ($size -le 34.4e9) { 'SDHC (4 à 32 Go)' }
    elseif ($size -le 2.2e12) { 'SDXC (64 Go à 2 To)' }
    else { 'SDUC (> 2 To)' }
}

function Get-RecommendedFs([double]$size) {
    if ($size -le 2.2e9) { 'FAT' } elseif ($size -le 34.4e9) { 'FAT32' } else { 'exFAT' }
}

# Ne liste QUE les supports amovibles (lecteurs SD, clés USB) — jamais le disque système
function Get-SdDisks {
    $removable = @{}
    foreach ($w in Get-CimInstance Win32_DiskDrive -ErrorAction SilentlyContinue) {
        if ("$($w.MediaType)" -like 'Removable*') { $removable[[int]$w.Index] = $true }
    }
    $sysLetter = $env:SystemDrive.TrimEnd(':')
    $result = @()
    foreach ($d in Get-Disk -ErrorAction SilentlyContinue) {
        if ($d.IsBoot -or $d.IsSystem) { continue }
        if (-not $d.Size -or $d.Size -le 0) { continue }
        $bus = "$($d.BusType)"
        $ok = ($bus -eq 'SD' -or $bus -eq 'MMC' -or ($bus -eq 'USB' -and $removable.ContainsKey([int]$d.Number)))
        if (-not $ok) { continue }
        $letters = @(Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue |
                     ForEach-Object { "$($_.DriveLetter)".Trim([char]0).Trim() } | Where-Object { $_ })
        if ($letters -contains $sysLetter) { continue }
        $result += $d
    }
    return $result
}

# ------------------------------------------------------------------ Tâche de fond
$worker = {
    $ErrorActionPreference = 'Stop'
    function Log([string]$m) { $sync.Queue.Enqueue(('[{0:HH:mm:ss}] {1}' -f (Get-Date), $m)) }
    function Phase([string]$p) { $sync.Phase = $p; Log "=== $p ===" }
    function Format-Size([double]$b) {
        if ($b -ge 1TB) { return ('{0:N2} To' -f ($b / 1TB)) }
        if ($b -ge 1GB) { return ('{0:N2} Go' -f ($b / 1GB)) }
        return ('{0:N0} Mo' -f ($b / 1MB))
    }
    function Check-Cancel { if ($sync.CancelRequested) { throw "Opération annulée par l'utilisateur." } }

    function Invoke-DiskPart([string[]]$Commands, [switch]$AllowFail) {
        $f = Join-Path $env:TEMP ('sdrescue_{0}.txt' -f [guid]::NewGuid())
        Set-Content -Path $f -Value $Commands -Encoding Ascii
        try {
            $out = & "$env:SystemRoot\System32\diskpart.exe" /s $f 2>&1
            $code = $LASTEXITCODE
        } finally { Remove-Item $f -Force -ErrorAction SilentlyContinue }
        foreach ($l in $out) {
            $t = "$l".Trim()
            if ($t -and $t -notmatch '^(Microsoft DiskPart|Copyright|Sur l.ordinateur|On computer)') { Log "   diskpart > $t" }
        }
        if ($code -ne 0 -and -not $AllowFail) { throw "DiskPart a renvoyé le code d'erreur $code." }
        return $code
    }

    function Get-FreeLetter {
        $used = @{}
        foreach ($dr in [IO.DriveInfo]::GetDrives()) { $used[$dr.Name.Substring(0, 1).ToUpper()] = $true }
        foreach ($v in Get-Volume -ErrorAction SilentlyContinue) { if ($v.DriveLetter) { $used["$($v.DriveLetter)".ToUpper()] = $true } }
        foreach ($c in [char[]]'SDRQPONMLKJIHGFEZYXWVUT') { if (-not $used.ContainsKey("$c")) { return "$c" } }
        throw 'Aucune lettre de lecteur libre.'
    }

    function Run-Job([scriptblock]$call) {
        $sync.JobActive = $true
        try { & $call } finally { $sync.JobActive = $false }
        if ($sync.Job.Cancelled) { throw "Opération annulée par l'utilisateur." }
    }

    $P = $sync.P
    $n = [int]$P.Disk
    $summary = New-Object System.Collections.Generic.List[string]
    try {
        # --- Contrôle de sécurité : le disque n'a pas changé depuis la sélection
        $d = Get-Disk -Number $n
        if ($d.IsBoot -or $d.IsSystem) { throw "Le disque $n est un disque système : refusé." }
        if ([int64]$d.Size -ne [int64]$P.Size -or "$($d.FriendlyName)" -ne "$($P.Name)") {
            throw "Le disque $n ne correspond plus à la carte sélectionnée (carte retirée ou changée ?). Opération annulée par sécurité."
        }
        Log "Disque $n : $($d.FriendlyName) — $(Format-Size $d.Size)"

        # ================================================= Diagnostic seul
        if ($P.Action -eq 'Scan') {
            Phase 'Diagnostic de surface en lecture seule'
            Run-Job { $sync.Job.Scan($n) }
            $j = $sync.Job
            $summary.Add("Diagnostic terminé sur $(Format-Size $j.DiskSize).")
            if ($j.BadBytes -eq 0) { $summary.Add('Aucun secteur illisible.') }
            else { $summary.Add("Zones illisibles : $(Format-Size $j.BadBytes) (premier défaut à $(Format-Size $j.FirstBad)).") }
            $sync.Summary = $summary -join "`r`n"
            Phase 'Terminé'
            return
        }

        # ================================================= Protection en écriture
        if ($P.Action -eq 'Unprotect') {
            Phase "Suppression de la protection en écriture"
            Invoke-DiskPart @("select disk $n", 'attributes disk clear readonly') -AllowFail | Out-Null
            try { Set-Disk -Number $n -IsReadOnly $false -ErrorAction Stop } catch { Log "   Set-Disk : $($_.Exception.Message)" }
            $k = 'HKLM:\SYSTEM\CurrentControlSet\Control\StorageDevicePolicies'
            if (Test-Path $k) {
                $wp = (Get-ItemProperty $k -ErrorAction SilentlyContinue).WriteProtect
                if ($wp) { Set-ItemProperty $k -Name WriteProtect -Value 0; Log '   Stratégie WriteProtect du registre remise à 0.' }
            }
            $ro = (Get-Disk -Number $n).IsReadOnly
            if ($ro) {
                $summary.Add("La carte est toujours en lecture seule.")
                $summary.Add("Vérifie le petit verrou « LOCK » sur le côté de la carte ou de l'adaptateur : il doit être en position haute (vers les contacts).")
                $summary.Add("Si le verrou est bon, le contrôleur de la carte s'est probablement mis en lecture seule définitive (fin de vie de la mémoire) : aucun logiciel ne peut l'annuler.")
            } else { $summary.Add('Protection en écriture retirée : la carte est inscriptible.') }
            $sync.Summary = $summary -join "`r`n"
            Phase 'Terminé'
            return
        }

        # ================================================= Formatage complet
        Log ("Paramètres : mode={0}, système={1}, cluster={2}, nom=« {3} », alignement 4 Mo={4}" -f $P.Mode, $P.Fs, $P.Unit, $P.Label, $P.Align)

        Phase 'Préparation du disque'
        $cmd = @('rescan', "select disk $n")
        if ($P.ClearRO) { $cmd += 'attributes disk clear readonly noerr' }
        $cmd += 'online disk noerr'
        Invoke-DiskPart $cmd -AllowFail | Out-Null
        if ((Get-Disk -Number $n).IsReadOnly) {
            throw "La carte est en lecture seule (verrou LOCK de la carte ou de l'adaptateur, ou carte en fin de vie)."
        }
        Invoke-DiskPart @("select disk $n", 'clean') | Out-Null
        Check-Cancel

        $j = $sync.Job
        switch ($P.Mode) {
            'Zero' { Phase 'Effacement intégral (0x00)'; Run-Job { $sync.Job.Wipe($n, [byte]0) } }
            'FF'   { Phase 'Effacement intégral (0xFF)'; Run-Job { $sync.Job.Wipe($n, [byte]255) } }
            'Test' { Phase 'Test intégral écriture / relecture'; Run-Job { $sync.Job.Test($n) } }
            default { Log 'Mode rapide : table de partitions et premiers secteurs réinitialisés.' }
        }
        Check-Cancel
        if ($P.Mode -ne 'Quick') {
            if ($j.BadBytes -eq 0) { $summary.Add("Surface : aucune erreur sur $(Format-Size $j.DiskSize).") }
            else { $summary.Add("Surface : $(Format-Size $j.BadBytes) en erreur (premier défaut à $(Format-Size $j.FirstBad)).") }
            if ($j.FakeDetected) { $summary.Add("⚠ Capacité réelle estimée : $(Format-Size $j.RealCapacity) au lieu de $(Format-Size $j.DiskSize) annoncés.") }
        }

        # --- Taille utile
        $usable = [int64]$d.Size
        $sizeArg = ''
        if ($j.FakeDetected -and $P.LimitFake -and $j.RealCapacity -gt 0) {
            $usable = [int64]$j.RealCapacity
            $sizeMb = [math]::Floor($usable / 1MB) - 8
            if ($sizeMb -lt 16) { throw 'Capacité utilisable trop faible : la carte est inutilisable.' }
            $sizeArg = " size=$sizeMb"
            Log "Partition limitée à $sizeMb Mo (zone fiable uniquement)."
        } elseif ($j.BadBytes -gt 0) {
            Log 'Des erreurs ont été trouvées : la carte risque de perdre des données, même formatée.'
        }

        # --- Système de fichiers et taille de cluster (norme SD Association)
        $fs = $P.Fs
        if ($fs -eq 'Auto') {
            if ($usable -le 2.2e9) { $fs = 'FAT' } elseif ($usable -le 34.4e9) { $fs = 'FAT32' } else { $fs = 'exFAT' }
        }
        $unit = $P.Unit
        if ($unit -eq 'Auto') {
            switch ($fs) {
                'FAT'   { $unit = '32K' }
                'FAT32' { $unit = '32K' }
                'exFAT' { if ($usable -le 520e9) { $unit = '128K' } else { $unit = '256K' } }
                default { $unit = '' }
            }
        }
        $label = $P.Label
        if ($fs -ne 'NTFS' -and $label.Length -gt 11) { $label = $label.Substring(0, 11) }
        if ($fs -like 'FAT*') { $label = $label.ToUpper() }

        # --- Partitionnement MBR (format attendu par les appareils photo, consoles, etc.)
        Phase 'Partitionnement (MBR)'
        $alignArg = if ($P.Align) { ' align=4096' } else { '' }
        Invoke-DiskPart @('rescan', "select disk $n", 'clean', 'convert mbr noerr', "create partition primary$sizeArg$alignArg") | Out-Null
        Check-Cancel

        # --- Formatage
        $letter = Get-FreeLetter
        Phase "Formatage en $fs$(if($unit){" (cluster $unit)"})"
        $unitArg = if ($unit) { " unit=$unit" } else { '' }
        $code = Invoke-DiskPart @("select disk $n", 'select partition 1', "format fs=$fs label=`"$label`"$unitArg quick", "assign letter=$letter") -AllowFail
        if ($code -ne 0) {
            Invoke-DiskPart @("select disk $n", 'select partition 1', "assign letter=$letter") -AllowFail | Out-Null
            if ($fs -eq 'FAT32') {
                Log 'DiskPart refuse le FAT32 sur cette taille : essai avec format.com…'
                $lab = ($label -replace '\s', '_')
                $out = & cmd.exe /c "echo.| format ${letter}: /FS:FAT32 /Q /V:$lab /A:32K /Y" 2>&1
                $code = $LASTEXITCODE
                $out | Where-Object { "$_".Trim() } | Select-Object -Last 4 | ForEach-Object { Log "   format > $_" }
                if ($code -ne 0) {
                    Log 'FAT32 impossible sur cette capacité : formatage en exFAT (norme SDXC).'
                    $fs = 'exFAT'; $unit = '128K'
                    $code = Invoke-DiskPart @("select disk $n", 'select partition 1', "format fs=exfat label=`"$label`" unit=128K quick") -AllowFail
                }
            }
            if ($code -ne 0) { throw "Le formatage a échoué (code $code). La carte est peut-être défaillante." }
        }
        $summary.Add("Carte formatée en $fs$(if($unit){", cluster $unit"}), nom « $label », lecteur ${letter}:")

        # --- Vérification
        if ($P.Chkdsk) {
            Phase 'Vérification du système de fichiers (chkdsk)'
            $out = & chkdsk.exe "${letter}:" 2>&1
            $out | Where-Object { "$_".Trim() } | Select-Object -Last 12 | ForEach-Object { Log "   chkdsk > $_" }
            if ($LASTEXITCODE -eq 0) { $summary.Add('chkdsk : aucun problème.') } else { $summary.Add("chkdsk : code $LASTEXITCODE (voir le journal).") }
        }

        $vol = Get-Volume -DriveLetter $letter -ErrorAction SilentlyContinue
        if ($vol) { $summary.Add("Espace disponible : $(Format-Size $vol.SizeRemaining) sur $(Format-Size $vol.Size).") }
        $sync.Summary = $summary -join "`r`n"
        Phase 'Terminé'
    }
    catch {
        $sync.Error = $_.Exception.Message
        Log "ERREUR : $($_.Exception.Message)"
        if ($summary.Count) { $sync.Summary = $summary -join "`r`n" }
    }
    finally {
        $sync.JobActive = $false
        $sync.Finished = $true
    }
}

# ------------------------------------------------------------------ État partagé
$sync = [hashtable]::Synchronized(@{
    Queue = New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'
    Job = $null; P = $null; Phase = ''; JobActive = $false
    Finished = $true; Error = $null; Summary = $null; CancelRequested = $false
})
$script:ps = $null; $script:rs = $null; $script:disks = @(); $script:busy = $false

# ------------------------------------------------------------------ Interface
$fontUI = New-Object Drawing.Font('Segoe UI', 9)
$fontBold = New-Object Drawing.Font('Segoe UI', 9, [Drawing.FontStyle]::Bold)
$accent = [Drawing.Color]::FromArgb(0, 90, 158)

function New-Ctl($type, $x, $y, $w, $h, $text = '') {
    $c = New-Object "System.Windows.Forms.$type"
    $c.Location = New-Object Drawing.Point($x, $y)
    $c.Size = New-Object Drawing.Size($w, $h)
    if ($text) { $c.Text = $text }
    $c.Font = $fontUI
    return $c
}

$form = New-Object Windows.Forms.Form
$form.Text = "$AppName $AppVersion — formatage bas niveau de cartes SD"
$form.ClientSize = New-Object Drawing.Size(900, 770)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.Font = $fontUI
$form.BackColor = [Drawing.Color]::FromArgb(245, 247, 250)
try { $form.Icon = [Drawing.SystemIcons]::Shield } catch {}

# En-tête
$header = New-Object Windows.Forms.Panel
$header.Location = New-Object Drawing.Point(0, 0); $header.Size = New-Object Drawing.Size(900, 62)
$header.BackColor = $accent
$lblTitle = New-Ctl Label 16 8 860 26 'SD Rescue'
$lblTitle.Font = New-Object Drawing.Font('Segoe UI', 15, [Drawing.FontStyle]::Bold); $lblTitle.ForeColor = 'White'
$lblSub = New-Ctl Label 18 36 860 20 'Effacement secteur par secteur, test de surface, détection des fausses cartes et formatage conforme à la norme SD'
$lblSub.ForeColor = [Drawing.Color]::FromArgb(210, 228, 245)
$header.Controls.AddRange(@($lblTitle, $lblSub))
$form.Controls.Add($header)

# --- 1. Carte
$grpDisk = New-Ctl GroupBox 12 72 430 250 '1. Carte SD'
$grpDisk.Font = $fontBold
$cboDisk = New-Ctl ComboBox 12 24 300 24; $cboDisk.DropDownStyle = 'DropDownList'
$btnRefresh = New-Ctl Button 318 23 100 26 'Actualiser'
$txtInfo = New-Ctl TextBox 12 56 406 182
$txtInfo.Multiline = $true; $txtInfo.ReadOnly = $true; $txtInfo.ScrollBars = 'Vertical'
$txtInfo.BackColor = 'White'; $txtInfo.Font = New-Object Drawing.Font('Consolas', 9)
$grpDisk.Controls.AddRange(@($cboDisk, $btnRefresh, $txtInfo))

# --- 2. Effacement
$grpMode = New-Ctl GroupBox 12 330 430 190 '2. Effacement'
$grpMode.Font = $fontBold
$rbQuick = New-Ctl RadioButton 12 22 410 22 'Rapide — réinitialise la table de partitions (quelques secondes)'
$rbZero  = New-Ctl RadioButton 12 46 410 22 'Complet — écrit 0x00 dans chaque secteur'
$rbFF    = New-Ctl RadioButton 12 70 410 22 'Complet — écrit 0xFF (état « effacé » natif de la flash)'
$rbTest  = New-Ctl RadioButton 12 94 410 22 'Test intégral — écrit puis relit chaque secteur'
$rbZero.Checked = $true
$lblModeHelp = New-Ctl Label 12 122 410 62 ''
$lblModeHelp.ForeColor = [Drawing.Color]::DimGray
$grpMode.Controls.AddRange(@($rbQuick, $rbZero, $rbFF, $rbTest, $lblModeHelp))

# --- 3. Formatage
$grpFmt = New-Ctl GroupBox 458 72 430 250 '3. Formatage'
$grpFmt.Font = $fontBold
$l1 = New-Ctl Label 12 28 130 20 'Système de fichiers :'
$cboFs = New-Ctl ComboBox 150 25 268 24; $cboFs.DropDownStyle = 'DropDownList'
[void]$cboFs.Items.AddRange(@('Auto (norme SD)', 'FAT32', 'exFAT', 'NTFS', 'FAT'))
$cboFs.SelectedIndex = 0
$l2 = New-Ctl Label 12 60 130 20 'Taille de cluster :'
$cboUnit = New-Ctl ComboBox 150 57 268 24; $cboUnit.DropDownStyle = 'DropDownList'
[void]$cboUnit.Items.AddRange(@('Auto (norme SD)', '4K', '8K', '16K', '32K', '64K', '128K', '256K'))
$cboUnit.SelectedIndex = 0
$l3 = New-Ctl Label 12 92 130 20 'Nom de volume :'
$txtLabel = New-Ctl TextBox 150 89 268 24 'SDCARD'
$txtLabel.MaxLength = 32
$chkAlign = New-Ctl CheckBox 12 124 406 22 'Aligner la partition sur 4 Mo (recommandé pour les cartes SD)'
$chkAlign.Checked = $true
$chkRO = New-Ctl CheckBox 12 148 406 22 'Retirer la protection en écriture logicielle avant de commencer'
$chkRO.Checked = $true
$chkLimit = New-Ctl CheckBox 12 172 406 22 'Si fausse capacité détectée : limiter la partition à la zone fiable'
$chkLimit.Checked = $true
$chkChk = New-Ctl CheckBox 12 196 406 22 'Vérifier le système de fichiers à la fin (chkdsk)'
$chkChk.Checked = $true
foreach ($c in @($l1, $l2, $l3)) { $c.Font = $fontUI }
$grpFmt.Controls.AddRange(@($l1, $cboFs, $l2, $cboUnit, $l3, $txtLabel, $chkAlign, $chkRO, $chkLimit, $chkChk))
foreach ($c in $grpFmt.Controls) { $c.Font = $fontUI }
foreach ($c in $grpMode.Controls) { $c.Font = $fontUI }
foreach ($c in $grpDisk.Controls) { if ($c -ne $txtInfo) { $c.Font = $fontUI } }

# --- Outils
$grpTools = New-Ctl GroupBox 458 330 430 190 'Outils'
$grpTools.Font = $fontBold
$btnScan = New-Ctl Button 12 24 200 34 'Diagnostic (lecture seule)'
$btnUnlock = New-Ctl Button 218 24 200 34 'Retirer la protection en écriture'
$btnExport = New-Ctl Button 12 64 200 34 'Exporter le journal…'
$btnDiskMgmt = New-Ctl Button 218 64 200 34 'Gestion des disques Windows'
$lblTools = New-Ctl Label 12 106 406 78 ("Le diagnostic lit toute la carte sans rien modifier : utile pour savoir si elle est fiable avant de tout effacer." +
    "`r`nLe verrou physique « LOCK » de la carte ou de l'adaptateur ne peut pas être contourné par logiciel.")
$lblTools.ForeColor = [Drawing.Color]::DimGray
$grpTools.Controls.AddRange(@($btnScan, $btnUnlock, $btnExport, $btnDiskMgmt, $lblTools))
foreach ($c in $grpTools.Controls) { $c.Font = $fontUI }

# --- Actions et progression
$btnStart = New-Ctl Button 12 530 700 42 'EFFACER ET FORMATER LA CARTE'
$btnStart.Font = New-Object Drawing.Font('Segoe UI', 11, [Drawing.FontStyle]::Bold)
$btnStart.BackColor = [Drawing.Color]::FromArgb(196, 43, 28); $btnStart.ForeColor = 'White'; $btnStart.FlatStyle = 'Flat'
$btnCancel = New-Ctl Button 722 530 166 42 'Annuler'
$btnCancel.Enabled = $false
$progress = New-Ctl ProgressBar 12 582 876 22
$progress.Maximum = 1000
$lblStatus = New-Ctl Label 12 608 876 20 'Prêt.'
$txtLog = New-Ctl TextBox 12 632 876 126
$txtLog.Multiline = $true; $txtLog.ReadOnly = $true; $txtLog.ScrollBars = 'Vertical'
$txtLog.BackColor = [Drawing.Color]::FromArgb(30, 30, 30); $txtLog.ForeColor = [Drawing.Color]::FromArgb(200, 230, 200)
$txtLog.Font = New-Object Drawing.Font('Consolas', 9)
$form.Controls.AddRange(@($grpDisk, $grpMode, $grpFmt, $grpTools, $btnStart, $btnCancel, $progress, $lblStatus, $txtLog))

$tip = New-Object Windows.Forms.ToolTip
$tip.SetToolTip($rbTest, 'Équivalent de H2testw : détecte les secteurs défectueux et les cartes dont la capacité est falsifiée.')
$tip.SetToolTip($chkAlign, 'Les cartes SD effacent par blocs de plusieurs Mo : un bon alignement améliore vitesse et durée de vie.')

# ------------------------------------------------------------------ Fonctions UI
function Add-Log([string]$m) { $txtLog.AppendText($m + "`r`n") }

function Update-ModeHelp {
    $t = if ($rbQuick.Checked) { "Efface seulement la structure (MBR, partitions). Les anciennes données restent physiquement présentes." }
    elseif ($rbZero.Checked) { "Réécrit toute la surface : supprime toute trace des anciennes données et corrige les structures corrompues. Durée ≈ capacité ÷ vitesse d'écriture." }
    elseif ($rbFF.Checked) { "Comme 0x00 mais avec la valeur d'une cellule flash vierge : peut aider certains contrôleurs à recycler les blocs." }
    else { "Écrit un motif unique dans chaque secteur puis relit tout : repère les secteurs défectueux et les fausses cartes. Durée ≈ 2 × l'effacement complet." }
    $lblModeHelp.Text = $t
}
foreach ($rb in @($rbQuick, $rbZero, $rbFF, $rbTest)) { $rb.Add_CheckedChanged({ Update-ModeHelp }) }
Update-ModeHelp

function Refresh-Disks {
    $cboDisk.Items.Clear(); $txtInfo.Clear()
    try { $script:disks = @(Get-SdDisks) } catch { $script:disks = @(); Add-Log "Erreur d'énumération : $($_.Exception.Message)" }
    foreach ($d in $script:disks) {
        [void]$cboDisk.Items.Add(('Disque {0} — {1} — {2}' -f $d.Number, $d.FriendlyName, (Format-Size $d.Size)))
    }
    if ($cboDisk.Items.Count -gt 0) { $cboDisk.SelectedIndex = 0 }
    else { $txtInfo.Text = "Aucune carte SD détectée.`r`n`r`nInsère la carte dans le lecteur puis clique sur « Actualiser ».`r`n`r`nPar sécurité, seuls les supports amovibles (lecteurs SD, clés USB) sont proposés : les disques internes et les disques durs externes n'apparaissent jamais." }
}

function Get-SelectedDisk {
    $i = $cboDisk.SelectedIndex
    if ($i -lt 0 -or $i -ge $script:disks.Count) { return $null }
    return $script:disks[$i]
}

function Show-DiskInfo {
    $d = Get-SelectedDisk
    if (-not $d) { return }
    $l = New-Object System.Collections.Generic.List[string]
    $l.Add("Disque n° $($d.Number) : $($d.FriendlyName)")
    $l.Add(('Capacité   : {0} ({1:N0} octets)' -f (Format-Size $d.Size), $d.Size))
    $l.Add("Type       : $(Get-SdClass $d.Size)")
    $l.Add("Bus        : $($d.BusType)    Table : $($d.PartitionStyle)")
    $l.Add("Lecture seule : $(if ($d.IsReadOnly) { 'OUI ⚠' } else { 'non' })")
    $l.Add("État       : $($d.HealthStatus) / $($d.OperationalStatus)")
    $l.Add("Conseillé  : $(Get-RecommendedFs $d.Size)")
    $l.Add('Partitions :')
    $parts = @(Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue)
    if (-not $parts.Count) { $l.Add('   (aucune partition lisible)') }
    foreach ($p in $parts) {
        $v = $p | Get-Volume -ErrorAction SilentlyContinue
        $dl = "$($p.DriveLetter)".Trim([char]0).Trim()
        $l.Add(('   n°{0}  {1,-10} {2,-3} {3,-6} {4}' -f $p.PartitionNumber, (Format-Size $p.Size), $(if ($dl) { "${dl}:" } else { '' }), $v.FileSystem, $v.FileSystemLabel))
    }
    $txtInfo.Text = $l -join "`r`n"
}

function Set-Busy([bool]$b) {
    $script:busy = $b
    foreach ($c in @($btnStart, $btnScan, $btnUnlock, $btnRefresh, $cboDisk, $grpMode, $grpFmt)) { $c.Enabled = -not $b }
    $btnCancel.Enabled = $b
    if ($b) { $btnStart.BackColor = [Drawing.Color]::Gray } else { $btnStart.BackColor = [Drawing.Color]::FromArgb(196, 43, 28) }
}

function Assert-SameDisk($d) {
    $cur = Get-Disk -Number $d.Number -ErrorAction SilentlyContinue
    if (-not $cur -or $cur.Size -ne $d.Size -or $cur.FriendlyName -ne $d.FriendlyName -or $cur.IsSystem -or $cur.IsBoot) {
        [Windows.Forms.MessageBox]::Show('La carte a été retirée ou a changé. Clique sur « Actualiser ».', $AppName, 'OK', 'Warning') | Out-Null
        Refresh-Disks
        return $false
    }
    return $true
}

function Start-Worker([hashtable]$params) {
    $sync.Job = New-Object SdJob
    $sync.P = $params
    $sync.Finished = $false; $sync.Error = $null; $sync.Summary = $null
    $sync.CancelRequested = $false; $sync.JobActive = $false; $sync.Phase = 'Démarrage'
    $script:rs = [runspacefactory]::CreateRunspace()
    $script:rs.Open()
    $script:rs.SessionStateProxy.SetVariable('sync', $sync)
    $script:ps = [powershell]::Create()
    $script:ps.Runspace = $script:rs
    [void]$script:ps.AddScript($worker.ToString())
    [void]$script:ps.BeginInvoke()
    $progress.Value = 0
    Set-Busy $true
    $timer.Start()
}

function Format-Eta([double]$s) {
    if ($s -lt 0) { return '…' }
    $t = [TimeSpan]::FromSeconds([math]::Round($s))
    return ('{0:00}:{1:00}:{2:00}' -f [math]::Floor($t.TotalHours), $t.Minutes, $t.Seconds)
}

# ------------------------------------------------------------------ Minuterie de suivi
$timer = New-Object Windows.Forms.Timer
$timer.Interval = 250
$timer.Add_Tick({
    $m = $null
    while ($sync.Queue.TryDequeue([ref]$m)) { Add-Log $m }
    $j = $sync.Job
    if ($j) { while ($j.Messages.TryDequeue([ref]$m)) { Add-Log ('           ' + $m) } }

    if ($sync.JobActive -and $j -and $j.Total -gt 0) {
        if ($progress.Style -ne 'Continuous') { $progress.Style = 'Continuous' }
        $pct = [math]::Min(1000, [int](1000.0 * $j.Done / $j.Total))
        $progress.Value = $pct
        $lblStatus.Text = ('{0} — {1:N1} % — {2:N1} Mo/s — temps restant {3}' -f $j.Status, ($pct / 10.0), $j.SpeedMBs, (Format-Eta $j.EtaSeconds))
    } elseif (-not $sync.Finished) {
        if ($progress.Style -ne 'Marquee') { $progress.Style = 'Marquee'; $progress.MarqueeAnimationSpeed = 30 }
        $lblStatus.Text = "$($sync.Phase)…"
    }

    if ($sync.Finished) {
        $timer.Stop()
        while ($sync.Queue.TryDequeue([ref]$m)) { Add-Log $m }
        try { $script:ps.Dispose(); $script:rs.Close(); $script:rs.Dispose() } catch {}
        $progress.Style = 'Continuous'
        Set-Busy $false
        if ($sync.Error) {
            $progress.Value = 0
            $lblStatus.Text = "Échec : $($sync.Error)"
            $msg = $sync.Error
            if ($sync.Summary) { $msg += "`r`n`r`n" + $sync.Summary }
            [Windows.Forms.MessageBox]::Show($msg, $AppName, 'OK', 'Error') | Out-Null
        } else {
            $progress.Value = 1000
            $lblStatus.Text = 'Terminé.'
            [Windows.Forms.MessageBox]::Show($sync.Summary, "$AppName — terminé", 'OK', 'Information') | Out-Null
        }
        Refresh-Disks
    }
})

# ------------------------------------------------------------------ Événements
$btnRefresh.Add_Click({ Refresh-Disks })
$cboDisk.Add_SelectedIndexChanged({ Show-DiskInfo })

$btnStart.Add_Click({
    $d = Get-SelectedDisk
    if (-not $d) { [Windows.Forms.MessageBox]::Show('Sélectionne d''abord une carte.', $AppName) | Out-Null; return }
    if (-not (Assert-SameDisk $d)) { return }

    $mode = if ($rbQuick.Checked) { 'Quick' } elseif ($rbZero.Checked) { 'Zero' } elseif ($rbFF.Checked) { 'FF' } else { 'Test' }
    $fs = @('Auto', 'FAT32', 'exFAT', 'NTFS', 'FAT')[$cboFs.SelectedIndex]
    $unit = if ($cboUnit.SelectedIndex -eq 0) { 'Auto' } else { "$($cboUnit.SelectedItem)" }
    $label = ($txtLabel.Text -replace '[^A-Za-z0-9 _\-]', '').Trim()
    if (-not $label) { $label = 'SDCARD' }

    if ($fs -eq 'FAT32' -and $d.Size -gt 34.4e9) {
        $r = [Windows.Forms.MessageBox]::Show("FAT32 n'est pas prévu par la norme SD au-delà de 32 Go (Windows le refuse souvent).`r`nL'outil essaiera quand même, puis basculera en exFAT si besoin.`r`n`r`nContinuer ?", $AppName, 'YesNo', 'Question')
        if ($r -ne 'Yes') { return }
    }
    if ($fs -eq 'FAT' -and $d.Size -gt 4GB) {
        [Windows.Forms.MessageBox]::Show('FAT (FAT16) est limité à 4 Go. Choisis FAT32 ou exFAT.', $AppName, 'OK', 'Warning') | Out-Null; return
    }

    $duration = ''
    if ($mode -ne 'Quick') {
        $mins = [math]::Ceiling($d.Size / 1MB / 15 / 60 * $(if ($mode -eq 'Test') { 2 } else { 1 }))
        $duration = "`r`nDurée estimée (à 15 Mo/s) : environ $mins minutes."
    }
    $text = "Disque $($d.Number) : $($d.FriendlyName) — $(Format-Size $d.Size)`r`n`r`n" +
            "TOUTES les données de cette carte seront DÉFINITIVEMENT effacées.$duration`r`n`r`n" +
            "Tape EFFACER pour confirmer :"
    $answer = [Microsoft.VisualBasic.Interaction]::InputBox($text, "$AppName — confirmation", '')
    if ($answer.Trim() -ne 'EFFACER') { Add-Log 'Opération non confirmée : rien n''a été modifié.'; return }

    $txtLog.Clear()
    Start-Worker @{
        Action = 'Format'; Disk = $d.Number; Size = [int64]$d.Size; Name = "$($d.FriendlyName)"
        Mode = $mode; Fs = $fs; Unit = $unit; Label = $label
        Align = $chkAlign.Checked; ClearRO = $chkRO.Checked; LimitFake = $chkLimit.Checked; Chkdsk = $chkChk.Checked
    }
})

$btnScan.Add_Click({
    $d = Get-SelectedDisk
    if (-not $d) { return }
    if (-not (Assert-SameDisk $d)) { return }
    $txtLog.Clear()
    Start-Worker @{ Action = 'Scan'; Disk = $d.Number; Size = [int64]$d.Size; Name = "$($d.FriendlyName)" }
})

$btnUnlock.Add_Click({
    $d = Get-SelectedDisk
    if (-not $d) { return }
    if (-not (Assert-SameDisk $d)) { return }
    Start-Worker @{ Action = 'Unprotect'; Disk = $d.Number; Size = [int64]$d.Size; Name = "$($d.FriendlyName)" }
})

$btnCancel.Add_Click({
    $sync.CancelRequested = $true
    if ($sync.Job) { $sync.Job.Cancel = $true }
    $lblStatus.Text = 'Annulation en cours (fin de l''étape en cours)…'
    $btnCancel.Enabled = $false
})

$btnExport.Add_Click({
    $dlg = New-Object Windows.Forms.SaveFileDialog
    $dlg.Filter = 'Fichier texte (*.txt)|*.txt'
    $dlg.FileName = 'SDRescue_journal_{0:yyyyMMdd_HHmm}.txt' -f (Get-Date)
    if ($dlg.ShowDialog() -eq 'OK') {
        $head = "$AppName $AppVersion — journal du $(Get-Date)`r`n$($txtInfo.Text)`r`n`r`n"
        [IO.File]::WriteAllText($dlg.FileName, $head + $txtLog.Text, [Text.Encoding]::UTF8)
    }
})

$btnDiskMgmt.Add_Click({ Start-Process 'diskmgmt.msc' })

$form.Add_FormClosing({
    param($s, $e)
    if ($script:busy) {
        $r = [Windows.Forms.MessageBox]::Show("Une opération est en cours. L'interrompre maintenant peut laisser la carte sans partition (il suffira de relancer un formatage).`r`n`r`nQuitter quand même ?", $AppName, 'YesNo', 'Warning')
        if ($r -ne 'Yes') { $e.Cancel = $true; return }
        $sync.CancelRequested = $true
        if ($sync.Job) { $sync.Job.Cancel = $true }
    }
})

$form.Add_Shown({
    Add-Log "$AppName $AppVersion prêt. Droits administrateur : OK."
    Refresh-Disks
})

[void]$form.ShowDialog()
