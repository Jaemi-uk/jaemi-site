#!/usr/bin/env python3
"""B1 recordings must all play at one loudness (Jaemi 1 Jan 2027: the sound went quieter and louder between questions).
Every recording in lab/b1-speak/audio.js must be in lab/b1-speak/audio/loudness.json with its current checksum and an
integrated loudness within 1.5 dB of -20 LUFS. --update measures new or changed files with ffmpeg and rewrites the list."""
import hashlib, json, re, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]; B = ROOT / "lab/b1-speak"; MAN = B / "audio/loudness.json"
TARGET, TOL = -20.0, 1.5
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()[:16]
def measure(p):
    o = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(p), "-af", "loudnorm=I=-20:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
    j = json.loads(o[o.rindex("{"):o.rindex("}") + 1]); return round(float(j["input_i"]), 2)
def main():
    upd = "--update" in sys.argv
    files = sorted(set(re.findall(r'"(audio/(?:m2|f2)/[0-9a-f]+\.mp3)"', (B / "audio.js").read_text(encoding="utf-8"))))
    man = json.loads(MAN.read_text()) if MAN.exists() else {}
    bad, new = [], {}
    for f in files:
        p = B / f; h = sha(p); e = man.get(f)
        if not e or e.get("sha") != h:
            if not upd: bad.append(f"{f}: not measured since it changed (run this script with --update)"); continue
            e = {"sha": h, "lufs": measure(p)}
        new[f] = e
        if abs(e["lufs"] - TARGET) > TOL: bad.append(f"{f}: {e['lufs']} LUFS, should be {TARGET} ± {TOL}")
    if upd: MAN.write_text(json.dumps(new, indent=0, sort_keys=True) + "\n")
    if bad:
        print("B1 recordings are not all the same loudness:"); [print("  " + b) for b in bad[:40]]; sys.exit(1)
    print(f"{len(files)} B1 recordings all within {TOL} dB of {TARGET} LUFS")
main()
