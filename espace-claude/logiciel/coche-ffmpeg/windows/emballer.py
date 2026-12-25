#!/usr/bin/env python3
"""Range ffmpeg, ses DLL et les polices dans ressources/ffmpeg.paquet.xz (inclus dans le .exe).
Usage : python3 emballer.py DOSSIER_FFMPEG_WINDOWS   (archive « win64-gpl-shared » décompressée)"""
import hashlib, lzma, os, struct, sys
ici = os.path.dirname(os.path.abspath(__file__)); src = sys.argv[1]
b = os.path.join(src, "bin")
fichiers = [os.path.join(b, f) for f in sorted(os.listdir(b)) if f != "ffplay.exe"] + [os.path.join(src, "LICENSE.txt")]
fichiers += ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"]
c = lzma.LZMACompressor(format=lzma.FORMAT_XZ, check=lzma.CHECK_CRC32,
                        filters=[{"id": lzma.FILTER_X86}, {"id": lzma.FILTER_LZMA2, "preset": 9, "dict_size": 1 << 26}])
h = hashlib.sha256(); sortie = os.path.join(ici, "ressources", "ffmpeg.paquet.xz")
with open(sortie, "wb") as s:
    for f in fichiers:
        d = open(f, "rb").read(); n = os.path.basename(f).encode()
        for m in (struct.pack("<I", len(n)), n, struct.pack("<Q", len(d)), d):
            h.update(m); s.write(c.compress(m))
        print(os.path.basename(f), len(d))
    s.write(c.compress(struct.pack("<I", 0))); s.write(c.flush())
open(os.path.join(ici, "ressources", "ffmpeg.empreinte"), "w").write(h.hexdigest()[:12])
print("paquet :", os.path.getsize(sortie))
