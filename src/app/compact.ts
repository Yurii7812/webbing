// ボードを、QR に入るほど小さい形にする(必要な物だけ。日時や id は持たない)
import { ROOT_ID, type LinkKind } from "../core/types";
import { Vault } from "../core/vault";

const KINDS: LinkKind[] = ["line", "arrow", "double", "dashed", "thick", "oppose", "part"];

export interface Compact {
  v: 3;
  t: string;
  /** 文字: [x, y, 題, 文字色, 背景色] */
  n: [number, number, string, number, number][];
  /** 線: [元の番号, 先の番号, 種類の番号, 文字?, 色?] */
  l: [number, number, number, string?, number?][];
  /** ペン: [色, 太さ, 蛍光(0/1), 座標…] */
  s: [number, number, number, ...number[]][];
}

export function toCompact(v: Vault, title: string): Compact {
  const items = v.itemsOf(ROOT_ID).filter((m) => v.get(m.id)?.type === "text");
  const idx = new Map(items.map((m, i) => [m.id, i]));
  const c: Compact = { v: 3, t: title, n: [], l: [], s: [] };
  for (const m of items) {
    const n = v.get(m.id)!;
    c.n.push([Math.round(m.x), Math.round(m.y), n.title, n.color || 0, n.fill || 0]);
  }
  for (const m of items) {
    for (const l of v.get(m.id)!.links) {
      const j = idx.get(l.to);
      if (j === undefined) continue;
      const row: Compact["l"][number] = [idx.get(m.id)!, j, Math.max(0, KINDS.indexOf(l.kind))];
      if (l.label || l.color) row.push(l.label ?? "", l.color || 0);
      c.l.push(row);
    }
  }
  for (const s of v.strokesOf(ROOT_ID)) c.s.push([s.c, s.w, s.hl ? 1 : 0, ...s.p.map((x) => Math.round(x))]);
  return c;
}

/** 空の Vault に、取り込んだ物を作る */
export function fillVault(v: Vault, c: Compact): void {
  const ids: string[] = [];
  v.tx(() => {
    for (const [x, y, title, color, fill] of c.n) ids.push(v.create({ type: "text", title: String(title ?? ""), group: ROOT_ID, x: +x || 0, y: +y || 0, color: +color || 0, fill: +fill || 0 }).id);
    for (const [a, b, k, label, color] of c.l) {
      if (!ids[a] || !ids[b] || a === b) continue;
      v.addLink(ids[a], ids[b], KINDS[k] ?? "line");
      if (label) v.setLinkLabel(ids[a], ids[b], String(label));
      if (color) v.setLinkProps(ids[a], ids[b], { color: +color });
    }
    for (const [col, w, hl, ...p] of c.s) v.addStroke(ROOT_ID, { c: +col || 0, w: +w || 3, hl: hl ? true : undefined, p: p.map(Number) });
  });
}

export function isCompact(o: unknown): o is Compact {
  return !!o && typeof o === "object" && (o as Compact).v === 3 && Array.isArray((o as Compact).n);
}
