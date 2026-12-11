// webbing: ボードのデータを 1 つの文字列に詰める / PNG に埋め込む / QR の読み書き
import qrcode from "qrcode-generator";
import jsQR from "jsqr";
import type { FileEntry } from "../core/vault";

function b64u(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64u(str: string): Uint8Array {
  str = str.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const run = async (bytes: Uint8Array, s: CompressionStream | DecompressionStream): Promise<Uint8Array> =>
  new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(s as unknown as ReadableWritablePair)).arrayBuffer());

export interface BoardData {
  title: string;
  files: FileEntry[];
}
/** 'z' + deflate(JSON) の base64url。圧縮が使えない環境では 'j' + 平文 */
export async function pack(b: BoardData): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 2, t: b.title, f: b.files.map((f) => [f.name, f.content]) }));
  if (typeof CompressionStream !== "undefined") return "z" + b64u(await run(bytes, new CompressionStream("deflate-raw")));
  return "j" + b64u(bytes);
}
export async function unpack(str: string): Promise<BoardData> {
  str = str.trim();
  const raw = unb64u(str.slice(1));
  let bytes = raw;
  if (str[0] === "z") {
    if (typeof DecompressionStream === "undefined") throw new Error("このブラウザでは開けません(新しいブラウザで開いてください)");
    bytes = await run(raw, new DecompressionStream("deflate-raw"));
  } else if (str[0] !== "j") throw new Error("webbing のデータではありません");
  const o = JSON.parse(new TextDecoder().decode(bytes));
  if (!o || o.v !== 2 || !Array.isArray(o.f)) throw new Error("webbing のデータではありません");
  return { title: String(o.t ?? ""), files: o.f.map((a: [string, string]) => ({ name: String(a[0]), content: String(a[1]) })) };
}

export function shareUrl(packed: string): string {
  return location.href.split("#")[0] + "#d=" + packed;
}
/** リンクや貼り付けた文字から、詰めたデータを取り出す */
export function packedFromText(text: string | null | undefined): string | null {
  const t = String(text ?? "").trim();
  const m = t.match(/[#&?]d=([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  return /^[zj][A-Za-z0-9_-]{4,}$/.test(t) ? t : null;
}

// ---- PNG の中(iTXt "webbing")----
let crcTable: Uint32Array | null = null;
function crc32(buf: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
export const isPng = (b: Uint8Array): boolean => b.length > 8 && SIG.every((v, i) => b[i] === v);
export function embedInPng(png: Uint8Array, text: string): Uint8Array {
  const enc = new TextEncoder();
  const kw = enc.encode("webbing"), tx = enc.encode(text);
  const data = new Uint8Array(kw.length + 5 + tx.length);
  data.set(kw, 0);
  data.set(tx, kw.length + 5);
  const body = new Uint8Array(4 + data.length);
  body.set(enc.encode("iTXt"), 0);
  body.set(data, 4);
  const chunk = new Uint8Array(12 + data.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length);
  chunk.set(body, 4);
  dv.setUint32(8 + data.length, crc32(body));
  const iend = png.length - 12; // IEND は常に最後の 12 バイト
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, iend), 0);
  out.set(chunk, iend);
  out.set(png.subarray(iend), iend + chunk.length);
  return out;
}
export function readFromPng(png: Uint8Array): string | null {
  if (!isPng(png)) return null;
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const dec = new TextDecoder();
  let p = 8;
  while (p + 12 <= png.length) {
    const len = dv.getUint32(p);
    const type = dec.decode(png.subarray(p + 4, p + 8));
    if (type === "iTXt") {
      const d = png.subarray(p + 8, p + 8 + len);
      const z = d.indexOf(0);
      if (z > 0 && dec.decode(d.subarray(0, z)) === "webbing") {
        let q = z + 3;
        q = d.indexOf(0, q) + 1;
        q = d.indexOf(0, q) + 1;
        return dec.decode(d.subarray(q));
      }
    }
    if (type === "IEND") break;
    p += 12 + len;
  }
  return null;
}

// ---- QR ----
export function makeQr(text: string) {
  const q = qrcode(0, "L");
  q.addData(text, "Byte");
  q.make();
  return q;
}
export function qrFits(text: string): boolean {
  try {
    makeQr(text);
    return true;
  } catch {
    return false;
  }
}
export function readQr(img: ImageData): string | null {
  return jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}
