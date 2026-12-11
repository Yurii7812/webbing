// 指で使うためのボタン・矢印の色分け・使い方の説明(2026-12-11 ジャーナリングの要望)
import type { LinkKind } from "../core/types";
import { lite, type Canvas } from "../renderer/canvas";
import { h } from "../renderer/ui";

lite.fixedColors = true; // 文字の色・線の色は変えられない(背景色は選べる)

/** 矢印の種類ごとの色(色番号は 1 赤 2 橙 3 黄 4 緑 5 青緑 6 青 7 紫 8 桃) */
const KIND_COLOR: Partial<Record<LinkKind, number>> = { line: 0, arrow: 6, double: 4, dashed: 2, part: 7, thick: 1, oppose: 1 };
export const kindColor = (k: LinkKind): number => KIND_COLOR[k] ?? 0;

export const coarse = () => matchMedia("(pointer: coarse)").matches;

/** 指用のボタン: 範囲選択・矢印・操作(選んだものの右クリックの代わり) */
export function touchButtons(getCv: () => Canvas | null): HTMLElement[] {
  const sel = h("button", { class: "tbtn draw touch-only", text: "範囲選択", title: "オンにすると、空いている所をなぞって範囲選択できます", "aria-pressed": "false" });
  const link = h("button", { class: "tbtn draw touch-only", text: "矢印", title: "オンにすると、文字から別の文字へなぞって矢印を引けます", "aria-pressed": "false" });
  const menu = h("button", { class: "tbtn draw touch-only", text: "操作", title: "選んだものの色・矢印の種類・削除など" });
  const flip = (b: HTMLElement, other: HTMLElement, key: "selectMode" | "linkMode") =>
    b.addEventListener("click", () => {
      const cv = getCv();
      if (!cv) return;
      cv[key] = !cv[key];
      cv[key === "selectMode" ? "linkMode" : "selectMode"] = false;
      b.setAttribute("aria-pressed", String(cv[key]));
      other.setAttribute("aria-pressed", "false");
    });
  flip(sel, link, "selectMode");
  flip(link, sel, "linkMode");
  menu.addEventListener("click", () => {
    const r = menu.getBoundingClientRect();
    getCv()?.openSelectionMenu(r.left, r.bottom + 4);
  });
  return [sel, link, menu];
}

const MANUAL = `
【ボードの使い方】
・書く: 空いている所をタップ(パソコンはクリック)。書き終わりは、外をタップ。
・動かす: 文字をなぞる。
・画面を動かす: 空いている所をなぞる。つまむと拡大・縮小。
・範囲選択: 「範囲選択」を押してから、空いている所をなぞる。
・矢印: 「矢印」を押してから、文字から別の文字までなぞる。矢印の種類は、矢印を選んで「操作」から。
・色: 文字を選んで「操作」から背景色を選ぶ。文字そのものの色は変えられません。
・消す: 選んで「操作」→ 削除。

【矢印の色】
種類で色が決まります。 線=灰色 / 矢印=青 / 両向き=緑 / 点線=橙 / 部分=紫

【みんなで書く】
「共有」で出る URL を送ると、相手はブラウザで開くだけで入れます。
ほかの人が書いたものは動かせますが、消せません。`;

export function manualButton(): HTMLElement {
  const b = h("button", { class: "tbtn draw", text: "?", title: "使い方" });
  b.addEventListener("click", () => {
    const close = h("button", { class: "btn primary", text: "閉じる" });
    const box = h("div", { class: "modal" }, h("div", { class: "modal-title", text: "使い方" }), h("pre", { class: "manual", text: MANUAL.trim() }), h("div", { class: "row-end" }, close));
    const back = h("div", { class: "backdrop" }, box);
    close.addEventListener("click", () => back.remove());
    back.addEventListener("click", (e) => e.target === back && back.remove());
    document.body.append(back);
  });
  return b;
}
