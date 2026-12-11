// 指で使うためのボタン・矢印の色分け・使い方の説明(2026-12-11 ジャーナリングの要望)
import { NEW_LINK_KINDS, type LinkKind } from "../core/types";
import { lite, PRESET_COLORS, type Canvas } from "../renderer/canvas";
import { kindPreview } from "../renderer/edgeshape";
import { T } from "../renderer/strings";
import { h, svg } from "../renderer/ui";

lite.fixedColors = true; // 文字の色は変えられない(背景色と線の色は選べる)

/**
 * 線の種類ごとの「いつもの色」(buresuto と同じ: 種類ごとに決められ、1 本ずつ変えることもできる)。
 * 色番号は 1 赤 2 橙 3 黄 4 緑 5 青緑 6 青 7 紫 8 桃、0 = 決めない
 */
const DEFAULT_EDGE_COLORS: Record<string, number> = { arrow: 6, dashed: 4, double: 1, part: 5 };
const EDGE_KEY = "webbing.edgeColors";
const loadEdgeColors = (): Record<string, number> => {
  try {
    return { ...DEFAULT_EDGE_COLORS, ...JSON.parse(localStorage.getItem(EDGE_KEY) ?? "{}") };
  } catch {
    return { ...DEFAULT_EDGE_COLORS };
  }
};
let edgeColors = loadEdgeColors();
export const kindColor = (k: LinkKind): number => edgeColors[k] ?? 0;

/** 線の設定: 種類ごとに、見本の線と色の見本を並べて、1 つずつ決める */
export function lineSettings(redraw: () => void): void {
  const rows = h("div", { class: "ls-rows" });
  const fill = () =>
    rows.replaceChildren(
      ...NEW_LINK_KINDS.map((k) => {
        const cur = edgeColors[k] ?? 0;
        const pv = svg("svg", { class: "ls-preview" + (cur ? " c" + cur : ""), viewBox: "0 0 64 14", width: 96, height: 21, "aria-hidden": "true" });
        pv.innerHTML = kindPreview(k);
        const sws = h("div", { class: "ls-sws" });
        for (let c = 0; c <= PRESET_COLORS; c++) {
          const b = h("button", { class: `sw c${c}${c === cur ? " active" : ""}`, title: c ? `${T.color} ${c}` : T.colorNoDefault, "aria-label": `${T.kinds[k]}: ${c ? T.color + " " + c : T.colorNoDefault}` });
          b.addEventListener("click", () => {
            edgeColors = { ...edgeColors, [k]: c };
            try {
              localStorage.setItem(EDGE_KEY, JSON.stringify(edgeColors));
            } catch {
              /* 覚えられなくても、この画面では使える */
            }
            redraw();
            fill();
          });
          sws.append(b);
        }
        return h("div", { class: "ls-row", "data-kind": k }, pv, h("span", { class: "ls-name", text: T.kinds[k] }), sws);
      }),
    );
  fill();
  const ok = h("button", { class: "btn primary", text: "OK" });
  const box = h("div", { class: "modal line-settings" }, h("div", { class: "modal-title", text: T.lineSettingsTitle }), h("p", { class: "muted small", text: T.lineSettingsHelp }), rows, h("div", { class: "row-end" }, ok));
  const back = h("div", { class: "backdrop" }, box);
  ok.addEventListener("click", () => back.remove());
  back.addEventListener("mousedown", (e) => e.target === back && back.remove());
  document.body.append(back);
}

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
・色: 文字を選んで「操作」から背景色を選ぶ。文字そのものの色は変えられません。線は 1 本ずつ色を変えられます。
・消す: 選んで「操作」→ 削除。

【矢印の色】
線を選んで「操作」→「線の設定…」で、種類ごとのいつもの色を決められます(はじめは 矢印=青 / 点線=緑 / 両向き=赤 / 部分=青緑)。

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
