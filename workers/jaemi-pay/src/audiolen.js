// How long a recorded answer really is, read from the file itself before any AI call (Jamie 2 Jan 12:59: the declared
// length alone let a 45 s clip be booked as 8 s). Supports what the B1 page records: MP4/M4A (iPhone Safari, including
// fragmented files), WebM (Chrome/Android MediaRecorder, clusters of unknown size), Ogg Opus and PCM WAV.
// Returns { ok: true, ms, kind } or { ok: false, why }. Pure, no I/O, bounded by the buffer it is given.

const u32 = (v, o) => v.getUint32(o);
const u64 = (v, o) => v.getUint32(o) * 4294967296 + v.getUint32(o + 4);

function mp4(v) {
  const n = v.byteLength, CONT = new Set(["moov", "trak", "mdia", "minf", "stbl", "mvex", "moof", "traf", "edts"]);
  let codec = "", oti = -1, mvhd = 0, mdhd = 0, mdts = 0, frag = 0, defDur = 0, defSize = 0, boxes = 0, sawFtyp = false, sawMoov = false;
  // Sample data must really be there (Jamie 2 Jan 14:05): sample tables (stsz/stsc/stco) or fragment runs (trun) must
  // point at bytes inside an mdat that is present in full. A file with its audio cut off is refused.
  const mdats = [], tracks = []; let cur = null, moofBytes = -1, fragSamples = 0, tableSamples = 0;
  const walk = (start, end, depth) => {
    let o = start;
    while (o + 8 <= end) {
      if (++boxes > 20000 || depth > 8) throw new Error("deep");
      let size = u32(v, o); const type = String.fromCharCode(v.getUint8(o + 4), v.getUint8(o + 5), v.getUint8(o + 6), v.getUint8(o + 7));
      let hdr = 8;
      if (size === 1) { if (o + 16 > end) throw new Error("short"); size = u64(v, o + 8); hdr = 16; }
      else if (size === 0) size = end - o;
      if (size < hdr || o + size > end) throw new Error("bad box " + type); // cut short (audio missing) or broken
      const b = o + hdr, e = o + size;
      if (depth === 0 && type === "ftyp") sawFtyp = true;
      if (type === "moov") sawMoov = true;
      if (type === "trak") tracks.push((cur = {}));
      if (type === "moof") moofBytes = 0;
      if (type === "mdat" && depth === 0) {
        mdats.push([b, e]);
        if (moofBytes >= 0) { if (e - b < moofBytes) throw new Error("fragment data short"); moofBytes = -1; }
      }
      if (CONT.has(type)) walk(b, e, depth + 1);
      else if (type === "stsz" && cur) {
        const fixed = u32(v, b + 4), cnt = u32(v, b + 8); if (cnt > 200000) throw new Error("samples");
        if (!fixed && b + 12 + 4 * cnt > e) throw new Error("stsz");
        cur.sizes = fixed ? Array(cnt).fill(fixed) : Array.from({ length: cnt }, (_, i) => u32(v, b + 12 + 4 * i));
      } else if (type === "stsc" && cur) {
        const cnt = u32(v, b + 4); if (b + 8 + 12 * cnt > e) throw new Error("stsc");
        cur.stsc = Array.from({ length: cnt }, (_, i) => [u32(v, b + 8 + 12 * i), u32(v, b + 12 + 12 * i)]);
      } else if ((type === "stco" || type === "co64") && cur) {
        const cnt = u32(v, b + 4), w = type === "co64" ? 8 : 4; if (b + 8 + w * cnt > e) throw new Error("stco");
        cur.off = Array.from({ length: cnt }, (_, i) => (w === 8 ? u64(v, b + 8 + 8 * i) : u32(v, b + 8 + 4 * i)));
      }
      else if (type === "mvhd" || type === "mdhd") {
        const ver = v.getUint8(b), ts = ver === 1 ? u32(v, b + 20) : u32(v, b + 12), d = ver === 1 ? u64(v, b + 24) : u32(v, b + 16);
        if (!ts) throw new Error("timescale");
        const ms = d && d !== 0xffffffff ? (d / ts) * 1000 : 0;
        if (type === "mvhd") mvhd = Math.max(mvhd, ms); else { mdhd = Math.max(mdhd, ms); mdts = ts; }
      } else if (type === "stsd") {
        codec = String.fromCharCode(v.getUint8(b + 12), v.getUint8(b + 13), v.getUint8(b + 14), v.getUint8(b + 15));
        // mp4a also carries MP3; the esds DecoderConfig object type must be AAC (0x40, or MPEG-2 AAC 0x66-0x68).
        for (let i = b; i + 8 < e; i++) if (u32(v, i) === 0x65736473) { // "esds"
          const len = (k) => { let c = 0; while (c < 4 && (v.getUint8(k + c) & 0x80)) c++; return k + c + 1; };
          let k = i + 8; // after the full-box version and flags
          if (v.getUint8(k) !== 0x03) break;
          k = len(k + 1); const fl = v.getUint8(k + 2); k += 3;
          if (fl & 0x80) k += 2; if (fl & 0x40) k += 1 + v.getUint8(k); if (fl & 0x20) k += 2;
          if (v.getUint8(k) === 0x04) oti = v.getUint8(len(k + 1));
          break;
        }
      } else if (type === "tfhd") {
        const fl = v.getUint32(b) & 0xffffff; let p = b + 8;
        if (fl & 1) p += 8; if (fl & 2) p += 4;
        defDur = fl & 8 ? u32(v, p) : defDur; if (fl & 8) p += 4;
        defSize = fl & 0x10 ? u32(v, p) : defSize;
      } else if (type === "trun") {
        const fl = v.getUint32(b) & 0xffffff, cnt = u32(v, b + 4); let p = b + 8;
        if (cnt > 100000) throw new Error("samples");
        if (fl & 1) p += 4; if (fl & 4) p += 4;
        const per = ((fl & 0x100) ? 4 : 0) + ((fl & 0x200) ? 4 : 0) + ((fl & 0x400) ? 4 : 0) + ((fl & 0x800) ? 4 : 0);
        if (p + per * cnt > e) throw new Error("trun");
        for (let i = 0; i < cnt; i++) {
          frag += fl & 0x100 ? u32(v, p) : defDur;
          const sz = fl & 0x200 ? u32(v, p + (fl & 0x100 ? 4 : 0)) : defSize;
          if (!sz) throw new Error("empty sample");
          if (moofBytes >= 0) moofBytes += sz; fragSamples++; p += per;
        }
      }
      o = e;
    }
  };
  walk(0, n, 0);
  if (!sawFtyp || !sawMoov) return { ok: false, why: "not_mp4" };
  if (codec !== "mp4a" || !(oti === 0x40 || (oti >= 0x66 && oti <= 0x68))) return { ok: false, why: "codec" }; // AAC only (what iPhone records)
  // Sample tables: every chunk's bytes inside a present mdat, and at least one non-empty sample somewhere.
  const inside = (a, z) => mdats.some(([mb, me]) => a >= mb && z <= me);
  for (const t of tracks) {
    if (!t.sizes || !t.sizes.length) continue;
    if (!t.stsc || !t.off) throw new Error("sample table");
    let si = 0;
    for (let c = 0; c < t.off.length; c++) {
      let spc = 0; for (const [first, n] of t.stsc) if (c + 1 >= first) spc = n;
      let bytes = 0; for (let k = 0; k < spc && si < t.sizes.length; k++, si++) { if (!t.sizes[si]) throw new Error("empty sample"); bytes += t.sizes[si]; }
      if (bytes && !inside(t.off[c], t.off[c] + bytes)) return { ok: false, why: "no_audio_data" };
    }
    if (si !== t.sizes.length) return { ok: false, why: "sample_table" };
    tableSamples += si;
  }
  if (!tableSamples && !fragSamples) return { ok: false, why: "no_audio_data" };
  if (moofBytes >= 0) return { ok: false, why: "no_audio_data" }; // a fragment without its data
  const fragMs = frag && mdts ? (frag / mdts) * 1000 : 0;
  const ms = Math.max(mvhd, mdhd, fragMs);
  return ms > 0 ? { ok: true, ms: Math.round(ms), kind: "mp4" } : { ok: false, why: "no_duration" };
}

function wav(v) {
  if (v.byteLength < 44 || u32(v, 0) !== 0x52494646 || u32(v, 8) !== 0x57415645) return { ok: false, why: "not_wav" };
  let o = 12, rate = 0, fmt = 0;
  while (o + 8 <= v.byteLength) {
    const id = u32(v, o), sz = v.getUint32(o + 4, true);
    if (id === 0x666d7420) { fmt = v.getUint16(o + 8, true); rate = v.getUint32(o + 16, true); } // byte rate
    else if (id === 0x64617461) {
      if (fmt !== 1 && fmt !== 3 && fmt !== 0xfffe) return { ok: false, why: "wav_codec" };
      if (!rate) return { ok: false, why: "wav_fmt" };
      const have = v.byteLength - o - 8;
      if (sz > have && sz !== 0xffffffff) return { ok: false, why: "no_audio_data" }; // audio cut off
      const bytes = Math.min(sz, have);
      if (!bytes) return { ok: false, why: "no_audio_data" };
      return { ok: true, ms: Math.round((bytes / rate) * 1000), kind: "wav" };
    }
    o += 8 + sz + (sz & 1);
  }
  return { ok: false, why: "wav_data" };
}

function ogg(v) {
  const n = v.byteLength;
  if (n < 47 || u32(v, 0) !== 0x4f676753) return { ok: false, why: "not_ogg" };
  // First page carries OpusHead; pre-skip at offset 10 of the packet.
  const segs = v.getUint8(26), p0 = 27 + segs;
  if (p0 + 19 > n || String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset + p0, 8)) !== "OpusHead") return { ok: false, why: "ogg_codec" };
  const pre = v.getUint16(p0 + 10, true);
  let last = -1;
  for (let o = n - 27; o >= 0; o--) if (u32(v, o) === 0x4f676753 && v.getUint8(o + 4) === 0) { last = o; break; }
  if (last < 0) return { ok: false, why: "ogg_pages" };
  const gp = v.getUint32(last + 6, true) + v.getUint32(last + 10, true) * 4294967296;
  if (!(gp > pre) || gp > 48000 * 3600) return { ok: false, why: "ogg_granule" };
  return { ok: true, ms: Math.round(((gp - pre) / 48000) * 1000), kind: "ogg" };
}

function webm(v) {
  const n = v.byteLength;
  if (n < 8 || u32(v, 0) !== 0x1a45dfa3) return { ok: false, why: "not_webm" };
  const vint = (o, keepMarker) => {
    const b = v.getUint8(o); let len = 1, m = 0x80;
    while (len <= 8 && !(b & m)) { len++; m >>= 1; }
    if (len > 8 || o + len > n) throw new Error("vint");
    let val = keepMarker ? b : b & (m - 1), allOnes = (b & (m - 1)) === m - 1;
    for (let i = 1; i < len; i++) { const x = v.getUint8(o + i); val = val * 256 + x; if (x !== 0xff) allOnes = false; }
    return { len, val, unknown: !keepMarker && allOnes };
  };
  // Masters we step into (their size may be "unknown" in a live recording); everything else is skipped by its size.
  const MASTER = new Set([0x18538067, 0x1549a966, 0x1f43b675, 0xa0, 0x1654ae6b, 0xae]);
  let codec = "", o = 0, scale = 1e6, dur = 0, cluster = null, maxTc = -1, steps = 0, blocks = 0;
  while (o < n) {
    if (++steps > 200000) throw new Error("steps");
    const id = vint(o, true); if (o + id.len >= n) break;
    const sz = vint(o + id.len, false), d = o + id.len + sz.len;
    if (MASTER.has(id.val)) { o = d; continue; }
    if (sz.unknown) throw new Error("unknown size leaf");
    const end = d + sz.val; if (end > n) throw new Error("cut short");
    if (id.val === 0x2ad7b1) { scale = 0; for (let i = d; i < end; i++) scale = scale * 256 + v.getUint8(i); }
    else if (id.val === 0x4489) dur = sz.val === 4 ? v.getFloat32(d) : sz.val === 8 ? v.getFloat64(d) : 0;
    else if (id.val === 0x86) codec = String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset + d, Math.min(sz.val, 32)));
    else if (id.val === 0xe7) { let t = 0; for (let i = d; i < end; i++) t = t * 256 + v.getUint8(i); cluster = t; }
    else if ((id.val === 0xa3 || id.val === 0xa1) && cluster != null) {
      const tr = vint(d, false), rel = v.getInt16(d + tr.len); blocks++;
      maxTc = Math.max(maxTc, cluster + rel);
    }
    o = end;
  }
  if (codec !== "A_OPUS") return { ok: false, why: "codec" }; // Opus only (what Chrome/Android record)
  const fromBlocks = maxTc >= 0 ? ((maxTc * scale) / 1e6) + 20 : 0; // + one Opus frame
  const fromInfo = dur > 0 ? (dur * scale) / 1e6 : 0;
  const ms = Math.max(fromBlocks, fromInfo);
  return ms > 0 && blocks > 0 ? { ok: true, ms: Math.round(ms), kind: "webm" } : { ok: false, why: "no_duration" };
}

export function audioLength(buf, type) {
  const v = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer, buf.byteOffset || 0, buf.byteLength);
  try {
    if (type === "audio/mp4" || type === "audio/x-m4a") return mp4(v);
    if (type === "audio/webm") return webm(v);
    if (type === "audio/ogg") return ogg(v);
    if (type === "audio/wav" || type === "audio/wave" || type === "audio/x-wav") return wav(v);
    return { ok: false, why: "type" };
  } catch (e) { return { ok: false, why: "malformed" }; }
}
