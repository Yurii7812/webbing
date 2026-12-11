/* webbing: データの詰め方 / PNG への埋め込み / QR の読み書き */
(function (g) {
  'use strict';
  const NCOL = 8;

  // ---- base64url ----
  function b64u(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64u(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    const bin = atob(str), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // ---- ボード <-> 小さな JSON ----
  // board: {title, nodes:[{id,x,y,text,c}], links:[[idA,idB]]}
  function toCompact(b) {
    const idx = new Map(b.nodes.map((n, i) => [n.id, i]));
    return {
      v: 1, t: b.title || '',
      n: b.nodes.map(n => [Math.round(n.x), Math.round(n.y), n.text, n.c | 0]),
      l: b.links.map(([a, c]) => [idx.get(a), idx.get(c)]).filter(p => p[0] !== undefined && p[1] !== undefined),
    };
  }
  function fromCompact(o, newId) {
    if (!o || o.v !== 1 || !Array.isArray(o.n)) throw new Error('webbing のデータではありません');
    const nodes = o.n.map(a => ({ id: newId(), x: +a[0] || 0, y: +a[1] || 0, text: String(a[2] ?? ''), c: ((+a[3] || 0) % NCOL + NCOL) % NCOL }));
    const links = (o.l || []).filter(p => nodes[p[0]] && nodes[p[1]] && p[0] !== p[1]).map(p => [nodes[p[0]].id, nodes[p[1]].id]);
    return { title: String(o.t || ''), nodes, links };
  }

  // ---- 圧縮して文字列に ----
  async function pack(board) {
    const bytes = new TextEncoder().encode(JSON.stringify(toCompact(board)));
    if (typeof CompressionStream !== 'undefined') {
      const out = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
      return 'z' + b64u(out);
    }
    return 'j' + b64u(bytes);
  }
  async function unpack(str, newId) {
    str = str.trim();
    const kind = str[0], raw = unb64u(str.slice(1));
    let bytes = raw;
    if (kind === 'z') {
      if (typeof DecompressionStream === 'undefined') throw new Error('このブラウザでは開けません（新しいブラウザで開いてください）');
      bytes = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    } else if (kind !== 'j') throw new Error('webbing のデータではありません');
    return fromCompact(JSON.parse(new TextDecoder().decode(bytes)), newId);
  }

  // ---- 共有リンク ----
  function shareUrl(packed) {
    const base = location.href.split('#')[0];
    return base + '#d=' + packed;
  }
  function packedFromText(text) {
    text = String(text || '').trim();
    const m = text.match(/[#&?]d=([A-Za-z0-9_-]+)/);
    if (m) return m[1];
    if (/^[zj][A-Za-z0-9_-]{4,}$/.test(text)) return text;
    return null;
  }

  // ---- PNG chunk (iTXt "webbing") ----
  let crcTable;
  function crc32(buf) {
    if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
  function isPng(b) { return b.length > 8 && SIG.every((v, i) => b[i] === v); }
  function embedInPng(png, text) {
    const enc = new TextEncoder();
    const kw = enc.encode('webbing'), tx = enc.encode(text);
    const data = new Uint8Array(kw.length + 5 + tx.length);
    data.set(kw, 0); // keyword, 0, compressionFlag=0, method=0, lang '' 0, translated '' 0
    data.set(tx, kw.length + 5);
    const type = enc.encode('iTXt');
    const body = new Uint8Array(4 + data.length); body.set(type, 0); body.set(data, 4);
    const chunk = new Uint8Array(12 + data.length), dv = new DataView(chunk.buffer);
    dv.setUint32(0, data.length); chunk.set(body, 4); dv.setUint32(8 + data.length, crc32(body));
    const iend = png.length - 12; // IEND は常に最後の 12 バイト
    const out = new Uint8Array(png.length + chunk.length);
    out.set(png.subarray(0, iend), 0); out.set(chunk, iend); out.set(png.subarray(iend), iend + chunk.length);
    return out;
  }
  function readFromPng(png) {
    if (!isPng(png)) return null;
    const dv = new DataView(png.buffer, png.byteOffset, png.byteLength), dec = new TextDecoder();
    let p = 8;
    while (p + 12 <= png.length) {
      const len = dv.getUint32(p), type = dec.decode(png.subarray(p + 4, p + 8));
      if (type === 'iTXt') {
        const d = png.subarray(p + 8, p + 8 + len);
        const z = d.indexOf(0);
        if (z > 0 && dec.decode(d.subarray(0, z)) === 'webbing') {
          let q = z + 3; // flag, method
          q = d.indexOf(0, q) + 1; // language
          q = d.indexOf(0, q) + 1; // translated keyword
          return dec.decode(d.subarray(q));
        }
      }
      if (type === 'IEND') break;
      p += 12 + len;
    }
    return null;
  }

  // ---- QR ----
  function makeQr(text) {
    const q = qrcode(0, 'L');
    q.addData(text, 'Byte');
    q.make();
    return q;
  }
  function qrFits(text) {
    try { makeQr(text); return true; } catch (e) { return false; }
  }
  function readQrFromImageData(img) {
    const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
    return r ? r.data : null;
  }

  g.WB = { NCOL, pack, unpack, shareUrl, packedFromText, embedInPng, readFromPng, isPng, makeQr, qrFits, readQrFromImageData };
})(window);
