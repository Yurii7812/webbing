// webbing 本体: BURESUTO のキャンバスを、PKM とグループ抜きで、ボード一覧つきで使う。
import { serializeNode } from "../core/frontmatter";
import { ROOT_ID, type TDNode } from "../core/types";
import { toJsonCanvas, toOutlineText } from "../core/share";
import { Vault, type FileEntry } from "../core/vault";
import { Canvas, lite, type View } from "../renderer/canvas";
lite.on = true; // グループ・ノート・タロットなどの PKM は使わない
import { h, showMenu, toast, askText, type MenuItem } from "../renderer/ui";
import { languageOfBrowser, setLanguage, T } from "../renderer/strings";
import { buildSvg } from "../renderer/exporter";
import { fillVault, isCompact, toCompact, type Compact } from "./compact";
import { kindColor, lineSettings, manualButton, touchButtons } from "./touchui";
import { authorOf } from "../core/session";
import { askMe, loadMe, runGuest, showPeople } from "./collab";
import { SharedClient } from "../renderer/shared";
import { boardOf } from "../core/session";
import { embedInPng, isPng, makeQr, pack, packedFromText, qrFits, readFromPng, readQr, shareUrl, unpack, type BoardData } from "./codec";

// アプリの窓口(window.buresuto)の代わり: 外のリンクだけ開き、ほかは「使えない」
const unsupported = async () => {
  throw new Error("webbing では使えません");
};
(window as unknown as { buresuto: unknown }).buresuto = new Proxy(
  { openExternal: async (u: string) => void window.open(u, "_blank", "noopener"), urlTitle: async () => null, paperIndex: async () => ({ pages: [] }) },
  { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : unsupported) },
);

// ---------- 保存(この端末のブラウザの中)----------
interface Meta {
  id: string;
  title: string;
  updated: number;
  nodes: number;
  thumb: string; // 一覧の小さな図(SVG の中身)
}
const IDX = "webbing.index", CUR = "webbing.current", BOARD = "webbing.board.", THEME = "webbing.theme";
const store = {
  get<T>(k: string, d: T): T {
    try {
      const s = localStorage.getItem(k);
      return s ? (JSON.parse(s) as T) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown): boolean {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  },
};
let metas: Meta[] = store.get<Meta[]>(IDX, []);
const newId = () => "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const saveIndex = () => store.set(IDX, metas);

interface Saved {
  files: FileEntry[];
  view?: View;
}

// ---------- 画面の骨組み ----------
let v: Vault;
let cv: Canvas | null = null;
let curId = "";
let curTitle = "";
let warned = false;

const titleBtn = h("button", { class: "tb-title", title: "ボード名を変える" });
const undoBtn = h("button", { class: "tbtn", text: "↶", title: "元に戻す (Ctrl+Z)" });
const redoBtn = h("button", { class: "tbtn", text: "↷", title: "やり直す (Ctrl+Y)" });
const penBtn = h("button", { class: "tbtn draw", text: T.pen, "aria-pressed": "false" });
const fitBtn = h("button", { class: "tbtn draw", text: "全体" });
const shareBtn = h("button", { class: "tbtn draw", text: "共有", title: "URL を送って、いっしょに書く(Wi-Fi の外でも使えます)" });
const peopleEl = h("span", { class: "shared-people" });
const saveBtn = h("button", { class: "tbtn draw", text: "保存 ▾" });
const openBtn = h("button", { class: "tbtn draw", text: "開く ▾" });
const themeBtn = h("button", { class: "tbtn i-theme", title: "明るさを切り替える" });
const listBtn = h("button", { class: "tbtn draw", text: "⌂ 一覧", title: "ボード一覧" });
const top = h(
  "div",
  { class: "topbar" },
  h("div", { class: "tb-left" }, listBtn, undoBtn, redoBtn),
  h("div", { class: "tb-center" }, titleBtn),
  h("div", { class: "tb-right" }, peopleEl, ...touchButtons(() => cv), penBtn, fitBtn, shareBtn, saveBtn, openBtn, manualButton(), themeBtn),
);
const wrap = h("div", { class: "pane web-pane" });
const boardsEl = h("div", { id: "boards", hidden: true });
wrap.append(boardsEl);
const fileInput = h("input", { type: "file", accept: "image/png,.png,.canvas,.json,.webbing,.md", hidden: true });
document.body.append(top, wrap, fileInput);

// ---------- テーマ ----------
function setTheme(t: "light" | "dark"): void {
  document.documentElement.dataset.theme = t;
  store.set(THEME, t);
}
setTheme(store.get<string>(THEME, "") === "dark" || (!localStorage.getItem(THEME) && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light");
themeBtn.addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

// ---------- ボードの出し入れ ----------
function thumbOf(vault: Vault, rectOf: (id: string) => { x: number; y: number; w: number; h: number } | undefined): { svg: string; count: number } {
  const items = vault.itemsOf(ROOT_ID);
  if (!items.length) return { svg: "", count: 0 };
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const m of items) pos.set(m.id, rectOf(m.id) ?? { x: m.x, y: m.y, w: 150, h: 40 });
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const r of pos.values()) (x0 = Math.min(x0, r.x), y0 = Math.min(y0, r.y), x1 = Math.max(x1, r.x + r.w), y1 = Math.max(y1, r.y + r.h));
  let g = "";
  for (const [id, a] of pos) {
    for (const l of vault.get(id)?.links ?? []) {
      const b = pos.get(l.to);
      if (b) g += `<line x1="${a.x + a.w / 2}" y1="${a.y + a.h / 2}" x2="${b.x + b.w / 2}" y2="${b.y + b.h / 2}" stroke="#8f8f8a" stroke-width="4"/>`;
    }
  }
  for (const r of pos.values()) g += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="8" fill="#fff" stroke="#bdbdb8" stroke-width="3"/>`;
  const p = 40;
  return { svg: `<svg viewBox="${x0 - p} ${y0 - p} ${x1 - x0 + p * 2} ${y1 - y0 + p * 2}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">${g}</svg>`, count: items.length };
}

function filesOf(vault: Vault): FileEntry[] {
  return [...vault.nodes].map(([id, node]) => ({ name: id + ".md", content: serializeNode(node as TDNode) }));
}
function saveNow(): void {
  if (!curId || !cv) return;
  const files = filesOf(v);
  const ok = store.set(BOARD + curId, { files, view: cv.getView() } satisfies Saved);
  if (!ok && !warned) {
    warned = true;
    toast("このブラウザには保存できません。「保存」でファイルや画像にしてください。");
  }
  const th = thumbOf(v, (id) => cv?.rectOf(id));
  const i = metas.findIndex((m) => m.id === curId);
  const m: Meta = { id: curId, title: curTitle, updated: Date.now(), nodes: th.count, thumb: th.svg };
  if (i < 0) metas.unshift(m);
  else {
    const same = metas[i].nodes === m.nodes && metas[i].thumb === m.thumb && metas[i].title === m.title;
    m.updated = same ? metas[i].updated : m.updated;
    metas[i] = m;
  }
  saveIndex();
}
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const saveSoon = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
};
addEventListener("pagehide", saveNow);

function setTitle(t: string): void {
  curTitle = t;
  titleBtn.textContent = t || "（名前なし）";
  titleBtn.classList.toggle("muted", !t);
  saveSoon();
}

function mount(files: FileEntry[], view: View | undefined, id: string, title: string): void {
  if (hosting) void stopShare(true);
  // 何も書かずに離れた空のボードは、一覧に残さない
  if (cv && !v.itemsOf(ROOT_ID).length && !v.strokesOf(ROOT_ID).length && !curTitle && curId !== id) {
    metas = metas.filter((x) => x.id !== curId);
    localStorage.removeItem(BOARD + curId);
    saveIndex();
    clearTimeout(saveTimer);
    curId = "";
  } else if (cv) saveNow();
  cv?.dispose();
  curId = id;
  localStorage.setItem(CUR, id);
  v = new Vault({ write: async () => {}, trash: async () => {} });
  try {
    v.load(files);
  } catch {
    v.load([]);
    toast("保存したボードを開けませんでした。");
  }
  v.onChange(() => (cv?.requestRender(), saveSoon(), syncUndo()));
  cv = new Canvas(
    {
      vault: v,
      openGroup: () => {},
      openBody: () => {},
      goToNode: () => {},
      pickGroup: async () => null,
      cardHover: () => {},
      onViewChange: () => saveSoon(),
      onSelectionChange: () => {},
      kindColor,
      openLineSettings: () => lineSettings(() => cv?.requestRender()),
      // 共有中は、ほかの人が書いたものは消せない(自分の・共有の前からあるものは消せる)
      canDelete: (id) => {
        if (!hosting) return true;
        const by = authorOf(v.get(id));
        return !by || by === hosting.client.me.pid;
      },
    },
    wrap,
  );
  cv.el.classList.add("web-canvas");
  cv.show(ROOT_ID, view ?? null);
  if (!view) cv.fitAll(true);
  cv.setPen({ on: false });
  penBtn.setAttribute("aria-pressed", "false");
  setTitle(title);
  boardsEl.hidden = true;
  cv.el.focus();
  syncUndo();
}
function syncUndo(): void {
  (undoBtn as HTMLButtonElement).disabled = !v.canUndo();
  (redoBtn as HTMLButtonElement).disabled = !v.canRedo();
}

function openBoard(id: string): void {
  const s = store.get<Saved | null>(BOARD + id, null);
  const m = metas.find((x) => x.id === id);
  mount(s?.files ?? [], s?.view, id, m?.title ?? "");
}
/** 空のボードを作る(名前は、一覧で後から付けられる) */
function newBoard(): void {
  mount([], undefined, newId(), "");
  saveNow();
  toast("新しいボードです。空いている所をダブルクリックで書き始められます");
}
/** 取り込んだボードは、今のボードを上書きせず、一覧に足す */
function addBoard(d: BoardData): void {
  mount(d.files, undefined, newId(), d.title);
  saveNow();
  toast("ボード一覧に追加しました");
}
function removeBoard(id: string): void {
  metas = metas.filter((m) => m.id !== id);
  localStorage.removeItem(BOARD + id);
  saveIndex();
  if (id === curId) {
    if (hosting) void stopShare(true);
    cv?.dispose();
    cv = null;
    curId = "";
    if (metas.length) openBoard(metas[0].id);
    else newBoard();
  }
}

// ---------- ボード一覧 ----------
const ago = (t: number) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
function showBoards(): void {
  if (cv) saveNow();
  cv?.commitDraft("esc");
  boardsEl.replaceChildren();
  const newBtn = h("button", { class: "btn primary", text: "＋ 新しいボード" });
  const importBtn = h("button", { class: "btn", text: "取り込む ▾" });
  newBtn.addEventListener("click", newBoard);
  importBtn.addEventListener("click", () => openMenu(importBtn));
  const grid = h("div", { class: "wl-grid" });
  for (const m of [...metas].sort((a, b) => b.updated - a.updated)) {
    const card = h("div", { class: "wl-card" + (m.id === curId ? " cur" : ""), role: "button", tabindex: 0 });
    const pic = h("div");
    pic.innerHTML = m.thumb || '<svg viewBox="0 0 10 5"></svg>';
    const x = h("button", { class: "wl-x", text: "✕", title: "このボードを消す" });
    card.append(pic, h("div", { class: "wl-meta" }, h("div", { class: "wl-name", text: m.title || "（名前なし）" }), h("div", { class: "wl-sub", text: `${m.nodes}個 ・ ${ago(m.updated)}` })), x);
    card.addEventListener("click", (e) => {
      if ((e.target as Element).closest(".wl-x")) {
        if (confirm(`「${m.title || "名前なし"}」を消しますか?(元に戻せません)`)) {
          removeBoard(m.id);
          if (!cv || boardsEl.hidden === false) showBoards();
        }
      } else openBoard(m.id);
    });
    card.addEventListener("keydown", (e) => e.key === "Enter" && card.click());
    grid.append(card);
  }
  boardsEl.append(
    h("div", { class: "wl-head" }, h("h1", { text: "webbing" }), h("div", { class: "wl-act" }, newBtn, importBtn)),
    grid,
    h("p", { class: "wl-foot", text: "ボードはこの端末の中に溜まっていきます。残したいものは「保存」で画像やファイルにしておくと安心です。" }),
  );
  boardsEl.hidden = false;
}
listBtn.addEventListener("click", () => (boardsEl.hidden ? showBoards() : cv && (boardsEl.hidden = true)));

// ---------- ボード名 ----------
titleBtn.addEventListener("click", async () => {
  const t = await askText("ボード名", curTitle);
  if (t !== null) setTitle(t.trim().slice(0, 60));
});

// ---------- 保存(書き出し)----------
const fileName = () => (curTitle || "webbing").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40) || "webbing";
function download(name: string, data: BlobPart, type: string): void {
  const a = h("a", { href: URL.createObjectURL(new Blob([data], { type })), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1500);
}
/** ボードを 1 枚の絵にする(画面の撮影ではなく、SVG に描き直す。ブラウザでも動く) */
async function boardImage(scale: number): Promise<HTMLCanvasElement> {
  const { svg, w, h: hh } = buildSvg(v, ROOT_ID, cv!);
  const img = new Image();
  const full = svg.includes("<svg") ? svg : `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}">${svg}</svg>`;
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(full);
  await img.decode();
  const k = Math.max(0.25, Math.min(scale, 8000 / Math.max(w, hh)));
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(hh * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
async function savePng(): Promise<void> {
  if (!cv) return;
  cv.commitDraft("esc");
  if (!v.itemsOf(ROOT_ID).length) return void toast("ボードが空です");
  const packed = await pack(toCompact(v, curTitle));
  const url = shareUrl(packed);
  const qr = qrFits(url) ? makeQr(url) : null;
  const board = await boardImage(2);
  // 右上に、目立たないように小さくQRを置く(枠や帯は付けない。ボードの地の色の上に直接)
  const bgPx = board.getContext("2d")!.getImageData(0, 0, 1, 1).data;
  const dark = (bgPx[0] * 299 + bgPx[1] * 587 + bgPx[2] * 114) / 1000 < 128;
  const cnt = qr ? qr.getModuleCount() : 0;
  const quiet = 2;
  const cell = qr ? Math.max(3, Math.min(4, Math.floor(240 / (cnt + quiet * 2)))) : 0;
  const qs = qr ? (cnt + quiet * 2) * cell : 0;
  const c = document.createElement("canvas");
  c.width = board.width;
  c.height = board.height + qs;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = `rgb(${bgPx[0]},${bgPx[1]},${bgPx[2]})`;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(board, 0, qs);
  if (qr) {
    const qx = c.width - qs - 8;
    ctx.fillStyle = dark ? "#d8d8d4" : "#1f1f1f";
    for (let r = 0; r < cnt; r++) for (let q = 0; q < cnt; q++) if (qr.isDark(r, q)) ctx.fillRect(qx + (q + quiet) * cell, (r + quiet) * cell, cell, cell);
  }
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
  if (!blob) return void toast("画像を作れませんでした");
  const png = embedInPng(new Uint8Array(await blob.arrayBuffer()), packed);
  download(fileName() + ".png", png as BlobPart, "image/png");
  toast(qr ? "画像を保存しました(QRつき)" : "画像を保存しました(大きいボードなのでQRは入りません。この画像を開くと取り込めます)", 4200);
}
async function copyLink(): Promise<void> {
  if (!v.itemsOf(ROOT_ID).length) return void toast("ボードが空です");
  const url = shareUrl(await pack(toCompact(v, curTitle)));
  try {
    await navigator.clipboard.writeText(url);
    toast("共有URLをコピーしました。送った相手がブラウザで開くと、このボードが入ります(Wi-Fi の外でも可)", 4200);
  } catch {
    await askText("このリンクをコピーしてください", url);
  }
}
// ---------- 共有(いっしょに書く)----------
interface ShareInfo { invite: string | null; lanInvite: string | null; local: string; code: string; tunnelError?: string }
const shareApi = (window as unknown as { webbingShare?: { start(s: unknown): Promise<ShareInfo>; stop(): Promise<void>; info?(): Promise<ShareInfo | null>; onChanged?(cb: (i: ShareInfo) => void): void } }).webbingShare;
let hosting: { client: SharedClient; info: ShareInfo } | null = null;
function setSharing(on: boolean): void {
  shareBtn.textContent = on ? "共有中" : "共有";
  shareBtn.classList.toggle("on", on);
}
async function stopShare(silent = false): Promise<void> {
  const h0 = hosting;
  if (!h0) return;
  hosting = null;
  h0.client.close();
  peopleEl.replaceChildren();
  cv?.setPresence([]);
  setSharing(false);
  await shareApi?.stop();
  if (!silent) toast("共有を終えました(ボードは手元に残っています)");
}
async function showInvite(): Promise<void> {
  if (!hosting) return;
  // トンネルが止まっていたら作り直してから見せる(URL が変わる)
  try { const i = await shareApi?.info?.(); if (i && hosting) hosting.info = i; } catch { /* 前の情報で見せる */ }
  if (!hosting) return;
  const { info } = hosting;
  const url = info.invite ?? info.lanInvite ?? "";
  const input = h("input", { class: "ask-input", value: url, readonly: true }) as HTMLInputElement;
  const copy = h("button", { class: "btn primary", text: "コピー" });
  const end = h("button", { class: "btn", text: "共有を終える" });
  const close = h("button", { class: "btn", text: "閉じる" });
  const note = info.invite
    ? "このURLを送ると、相手はブラウザで開くだけで、いっしょに書けます(Wi-Fi の外でも可)。このアプリを開いている間だけ使えます。"
    : `インターネット側のURLを作れませんでした(${info.tunnelError ?? "不明"})。同じ Wi-Fi の中だけで使えます。`;
  const box = h("div", { class: "modal" }, h("div", { class: "modal-title", text: "いっしょに書く" }), h("p", { class: "muted small", text: note }), input, h("div", { class: "row-end" }, end, close, copy));
  const back = h("div", { class: "backdrop" }, box);
  copy.addEventListener("click", async () => {
    input.select();
    try { await navigator.clipboard.writeText(url); toast("URLをコピーしました"); } catch { /* 選択したので手でコピーできる */ }
  });
  close.addEventListener("click", () => back.remove());
  end.addEventListener("click", () => (back.remove(), void stopShare()));
  document.body.append(back);
  input.select();
}
async function startShare(): Promise<void> {
  if (!cv) return;
  if (!shareApi) return void copyLink(); // ブラウザ版は、データ入りのリンクを送る形
  if (hosting) return void showInvite();
  const me = loadMe() ?? (await askMe("共有をはじめる", "はじめる"));
  cv.commitDraft("esc");
  toast("共有の準備中…(外から開けるようになるのを確かめるので、30 秒〜1 分ほどかかります)", 60000);
  try {
    const state = boardOf(v);
    state.title = curTitle;
    const info = await shareApi.start(state);
    const client = new SharedClient(info.local, info.code, me, true, "app", v);
    await client.connect();
    hosting = { client, info };
    client.onEnd = () => void stopShare(true).then(() => toast("共有が切れました"));
    client.onReconnecting = (on) => on && toast("つながりが切れたので、つなぎ直しています…", 4000);
    showPeople(client, me, cv, peopleEl);
    setSharing(true);
    shareApi.onChanged?.((i) => {
      if (!hosting) return;
      const was = hosting.info.invite;
      hosting.info = i;
      if (!i.invite && was) toast("外からの招待が切れました。作り直しています…", 6000);
      else if (i.invite && i.invite !== was) toast("外からの招待を作り直しました(URL が変わりました)。「共有中」から新しい URL を送ってください", 9000);
    });
    void showInvite();
  } catch (e) {
    await shareApi.stop();
    toast("共有をはじめられませんでした: " + ((e as Error).message || e), 5000);
  }
}
shareBtn.addEventListener("click", () => void startShare());
saveBtn.addEventListener("click", () => {
  if (!cv) return;
  const r = saveBtn.getBoundingClientRect();
  const rect = (id: string) => cv!.rectOf(id);
  showMenu(r.left, r.bottom + 4, [
    { label: "画像で保存(PNG・QRつき)", desc: "画像の中にボードが入ります。読み取ると取り込めます", action: () => void savePng() },
    { label: "URL で共有(リンクをコピー)", desc: "Wi-Fi の外でも開けます。開くと相手の一覧に追加されます", action: () => void copyLink() },
    { label: "ファイルで保存(.webbing)", desc: "データだけのファイル", action: async () => download(fileName() + ".webbing", await pack(toCompact(v, curTitle)), "text/plain") },
    { label: ".canvas で書き出す", desc: "Obsidian などで開けます", action: () => download(fileName() + ".canvas", toJsonCanvas(v, ROOT_ID, rect), "application/json") },
    { label: "箇条書き(.md)で書き出す", action: () => download(fileName() + ".md", toOutlineText(v, ROOT_ID, rect), "text/markdown") },
  ]);
});

// ---------- 取り込み ----------
function compactToBoard(c: Compact): BoardData {
  const tmp = new Vault({ write: async () => {}, trash: async () => {} });
  tmp.load([]);
  fillVault(tmp, c);
  return { title: c.t, files: filesOf(tmp) };
}
async function importPacked(packed: string): Promise<void> {
  try {
    const o = await unpack(packed);
    if (!isCompact(o)) throw new Error("webbing のデータではありません");
    addBoard(compactToBoard(o));
  } catch (e) {
    toast((e as Error).message || "読み込めませんでした");
  }
}
async function qrFromBlob(blob: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return readQr(ctx.getImageData(0, 0, c.width, c.height));
}
async function importFile(f: File): Promise<void> {
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (isPng(bytes) || /^image\//.test(f.type)) {
      let packed = isPng(bytes) ? readFromPng(bytes) : null;
      if (!packed) packed = packedFromText(await qrFromBlob(f));
      return packed ? importPacked(packed) : void toast("この画像には webbing のデータもQRも見つかりませんでした");
    }
    const text = new TextDecoder().decode(bytes);
    const p = packedFromText(text);
    if (p) return importPacked(p);
    // .canvas(JSON Canvas)は新しいボードとして取り込む
    const probe = new Vault({ write: async () => {}, trash: async () => {} });
    probe.load([]);
    const tmp = h("div");
    document.body.append(tmp);
    const c2 = new Canvas({ vault: probe, openGroup: () => {}, openBody: () => {}, goToNode: () => {}, pickGroup: async () => null, cardHover: () => {}, onViewChange: () => {}, onSelectionChange: () => {} }, tmp);
    c2.show(ROOT_ID, null);
    const ok = c2.importJsonCanvas(text, { x: 0, y: 0 });
    c2.dispose();
    tmp.remove();
    if (!ok) return void toast("読み込めませんでした");
    addBoard({ title: f.name.replace(/\.[^.]+$/, ""), files: filesOf(probe) });
  } catch (e) {
    toast("読み込めませんでした: " + ((e as Error).message || e));
  }
}
fileInput.addEventListener("change", () => {
  const f = fileInput.files?.[0];
  fileInput.value = "";
  if (f) void importFile(f);
});
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (f && /\.(png|webbing|canvas|json)$/i.test(f.name) ) (e.preventDefault(), void importFile(f));
});
function pasteLink(): void {
  void askText("共有されたリンクを貼り付けてください", "").then((t) => {
    if (t === null) return;
    const p = packedFromText(t);
    p ? void importPacked(p) : toast("webbing のリンクではありません");
  });
}
let camStream: MediaStream | null = null;
async function scanCamera(): Promise<void> {
  const video = h("video", { playsinline: true, muted: true, style: "width:100%;max-height:60vh;border-radius:8px;background:#000" }) as HTMLVideoElement;
  const close = h("button", { class: "btn", text: "閉じる" });
  const back = h("div", { class: "backdrop" }, h("div", { class: "modal" }, h("div", { class: "modal-title", text: "QRコードを枠に入れてください" }), video, h("div", { class: "row-end" }, close)));
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
  } catch {
    return void toast("カメラが使えません(許可されているか確認してください)");
  }
  video.srcObject = camStream;
  document.body.append(back);
  await video.play().catch(() => {});
  let run = true;
  const stop = () => {
    run = false;
    camStream?.getTracks().forEach((t) => t.stop());
    camStream = null;
    back.remove();
  };
  close.addEventListener("click", stop);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const loop = () => {
    if (!run) return;
    if (video.videoWidth) {
      const s = Math.min(1, 720 / video.videoWidth);
      c.width = video.videoWidth * s;
      c.height = video.videoHeight * s;
      ctx.drawImage(video, 0, 0, c.width, c.height);
      const p = packedFromText(readQr(ctx.getImageData(0, 0, c.width, c.height)));
      if (p) return (stop(), void importPacked(p));
    }
    setTimeout(loop, 120);
  };
  loop();
}
function openMenu(anchor: HTMLElement): void {
  const r = anchor.getBoundingClientRect();
  const items: MenuItem[] = [
    { label: "ファイル・画像を選ぶ…", desc: "QRつきの画像、.webbing、.canvas", action: () => fileInput.click() },
    { label: "カメラでQRを読む", desc: "画面や紙のQRをその場で取り込む", action: () => void scanCamera() },
    { label: "リンクを貼り付ける", desc: "共有されたリンク", action: pasteLink },
  ];
  showMenu(r.left, r.bottom + 4, items);
}
openBtn.addEventListener("click", () => openMenu(openBtn));
addEventListener("paste", (e) => {
  if ((e.target as Element)?.closest?.("input, textarea, .ProseMirror")) return;
  const f = [...(e.clipboardData?.files ?? [])][0];
  if (f) return (e.preventDefault(), void importFile(f));
  const p = packedFromText(e.clipboardData?.getData("text"));
  if (p) return (e.preventDefault(), void importPacked(p));
  e.preventDefault();
  cv?.pasteCopies();
});

// ---------- 操作 ----------
undoBtn.addEventListener("click", () => v.undo());
redoBtn.addEventListener("click", () => v.redo());
fitBtn.addEventListener("click", () => cv?.fitAll());
penBtn.addEventListener("click", () => {
  if (!cv) return;
  cv.setPen({ on: !cv.pen.on });
  penBtn.setAttribute("aria-pressed", String(cv.pen.on));
});
addEventListener("keydown", (e) => {
  if (!cv || !boardsEl.hidden || document.querySelector(".backdrop")) return;
  if ((e.target as Element)?.closest?.("input, textarea, .ProseMirror")) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey && k === "z") (v.undo(), e.preventDefault());
  else if (e.ctrlKey && k === "y") (v.redo(), e.preventDefault());
  else if (e.key === "Escape" && cv.pen.on) (penBtn.click(), e.preventDefault());
  else if (cv.handleKey(e)) e.preventDefault();
});

// ---------- 起動 ----------
async function main(): Promise<void> {
  setLanguage(languageOfBrowser());
  const room = location.hash.match(/^#([a-z]+-[a-z]+-\d{4})$/);
  if (room && /^https?:/.test(location.protocol)) return runGuest(room[1]);
  const code = location.hash.match(/[#&]d=([A-Za-z0-9_-]+)/);
  const cur = localStorage.getItem(CUR);
  if (cur && metas.some((m) => m.id === cur)) openBoard(cur);
  else if (metas.length) openBoard(metas[0].id);
  else newBoard();
  if (code) {
    history.replaceState(null, "", location.pathname + location.search);
    await importPacked(code[1]);
  }
  addEventListener("hashchange", () => {
    const m = location.hash.match(/[#&]d=([A-Za-z0-9_-]+)/);
    if (m) (history.replaceState(null, "", location.pathname + location.search), void importPacked(m[1]));
  });
}
void main();
