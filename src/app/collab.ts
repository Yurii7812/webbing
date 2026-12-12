// みんなで同じボードを使う(共有)。開く人(アプリ)と、招待の URL からブラウザで入る人の、画面の側。
import { ROOT_ID, type TDNode } from "../core/types";
import { authorOf } from "../core/session";
import { toJsonCanvas, toOutlineText } from "../core/share";
import { Canvas } from "../renderer/canvas";
import { SharedClient, type Me } from "../renderer/shared";
import { h, showMenu, toast } from "../renderer/ui";
import { T } from "../renderer/strings";
import { kindColor, lineSettings, manualButton, touchButtons } from "./touchui";

const COLORS = ["#e5484d", "#f76b15", "#ffb224", "#30a46c", "#12a594", "#0090ff", "#6e56cf", "#d6409f"];
const ME = "webbing.me";

export function loadMe(): Me | null {
  try {
    const m = JSON.parse(localStorage.getItem(ME) ?? "null");
    return m?.pid && m.name ? m : null;
  } catch {
    return null;
  }
}
/** 名前と色を聞く(この端末に覚える) */
export function askMe(heading: string, go_: string): Promise<Me> {
  return new Promise((ok) => {
    const old = loadMe();
    const name = h("input", { class: "ask-input", placeholder: "名前", value: old?.name ?? "" }) as HTMLInputElement;
    let color = old?.color ?? COLORS[Math.floor(Math.random() * COLORS.length)];
    const chips = h("div", { class: "web-colors" });
    for (const [i, c] of COLORS.entries()) {
      const label = T.shareColorNames[i];
      const b = h("button", { class: "web-color" + (c === color ? " on" : ""), title: label, "aria-label": label });
      b.style.background = c;
      b.addEventListener("click", () => {
        color = c;
        chips.querySelectorAll(".web-color").forEach((x) => x.classList.toggle("on", x === b));
      });
      chips.append(b);
    }
    const go = h("button", { class: "btn primary", text: go_ });
    const box = h("div", { class: "modal web-join" }, h("div", { class: "modal-title", text: heading }), h("p", { class: "muted small", text: "この共有ボードでほかの人に見せる名前と色(色が重なったときは、自動で空いている色になります)" }), name, chips, h("div", { class: "row-end" }, go));
    const back = h("div", { class: "backdrop" }, box);
    const done = () => {
      if (!name.value.trim()) return name.focus();
      const me: Me = { pid: old?.pid ?? Math.random().toString(36).slice(2, 12), name: name.value.trim().slice(0, 30), color };
      try {
        localStorage.setItem(ME, JSON.stringify(me));
      } catch {
        /* 覚えられなくても入れる */
      }
      back.remove();
      ok(me);
    };
    go.addEventListener("click", done);
    name.addEventListener("keydown", (e) => e.key === "Enter" && !e.isComposing && done());
    document.body.append(back);
    name.focus();
  });
}

/** 一緒にいる人の名前と、ほかの人のマウスの場所を、画面に出す */
export function showPeople(c: SharedClient, me: Me, cv: Canvas, people: HTMLElement): void {
  const presence = () => {
    const now = Date.now();
    cv.setPresence(
      [...c.cursors]
        .filter(([pid, p]) => pid !== me.pid && now - p.at < 20000)
        .map(([pid, p]) => ({ x: p.x, y: p.y, name: c.personOf(pid)?.name ?? "?", color: c.personOf(pid)?.color ?? "#888" })),
    );
  };
  const render = () =>
    people.replaceChildren(
      ...c.people.map((p) => {
        const chip = h("span", { class: "shared-person", title: p.name + (p.pid === me.pid ? T.shareYou : "") }, h("span", { class: "sp-dot" }), p.name);
        chip.style.setProperty("--pc", p.color);
        return chip;
      }),
    );
  render();
  c.onPeople = () => (render(), presence());
  c.onCursor = presence;
  cv.el.addEventListener("pointermove", (e) => {
    const p = cv.toWorld(e.clientX, e.clientY);
    c.sendCursor(p.x, p.y);
  });
}

/** 招待の URL(…/#合言葉)から入った人の画面 */
export async function runGuest(code: string): Promise<void> {
  // 個人用の画面(一覧など)は使わない
  document.querySelectorAll("body > :not(script)").forEach((e) => e.remove());
  const me = await askMe("webbing の共有ボードに入る", "入る");
  const ws = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
  const c = new SharedClient(ws, code, me, false, "web");
  const msg = h("p", { class: "web-msg", text: T.shareJoining });
  document.body.append(msg);
  try {
    await c.connect();
  } catch (e) {
    msg.textContent = T.shareFailed((e as Error).message);
    return;
  }
  msg.remove();
  const v = c.vault;
  const title = h("span", { class: "tb-title", text: "👥 " + (c.title && c.title !== "ホーム" ? c.title : T.shareUntitled) });
  const people = h("span", { class: "shared-people" });
  const pen = h("button", { class: "tbtn draw", text: T.pen, "aria-pressed": "false" });
  const fit = h("button", { class: "tbtn draw", text: "全体" });
  const take = h("button", { class: "tbtn draw", text: "持ち帰る ▾" });
  const top = h("div", { class: "topbar" }, h("div", { class: "tb-left" }, people), h("div", { class: "tb-center" }, title), h("div", { class: "tb-right" }, ...touchButtons(() => cv), pen, fit, take, manualButton()));
  const wrap = h("div", { class: "pane web-pane" });
  document.body.append(top, wrap);
  const cv: Canvas = new Canvas(
    {
      vault: v,
      openGroup: () => toast(T.sharedNoGroup),
      openBody: () => toast(T.sharedNoNote),
      goToNode: () => {},
      pickGroup: async () => null,
      cardHover: () => {},
      onViewChange: () => {},
      onSelectionChange: () => {},
      kindColor,
      openLineSettings: () => lineSettings(() => cv?.requestRender()),
      // ほかの人が書いたものは動かせるが、消せない(自分で書いたものだけ消せる)
      canDelete: (id) => authorOf(v.get(id)) === me.pid,
      canEditText: (id) => {
        const by = authorOf(v.get(id));
        return !by || by === me.pid;
      },
      nodeDecor: (n: TDNode, el: HTMLElement) => {
        if (typeof n.extra.byColor !== "string") return;
        const dot = h("span", { class: "by-dot", title: T.shareBy(String(n.extra.byName ?? "?")) });
        dot.style.setProperty("--pc", String(n.extra.byColor));
        el.append(dot);
      },
    },
    wrap,
  );
  cv.el.classList.add("web-canvas");
  cv.show(ROOT_ID, null);
  cv.fitAll(true);
  cv.el.focus();
  v.onChange(() => cv.requestRender());
  pen.addEventListener("click", () => {
    cv.setPen({ on: !cv.pen.on });
    pen.setAttribute("aria-pressed", String(cv.pen.on));
  });
  fit.addEventListener("click", () => cv.fitAll());
  addEventListener("keydown", (e) => {
    if (document.querySelector(".backdrop")) return;
    if ((e.target as Element)?.closest?.("input, textarea, .ProseMirror")) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === "z") (v.undo(), e.preventDefault());
    else if (e.ctrlKey && k === "y") (v.redo(), e.preventDefault());
    else if (e.key === "Escape" && cv.pen.on) (pen.click(), e.preventDefault());
    else if (cv.handleKey(e)) e.preventDefault();
  });
  addEventListener("paste", (e) => {
    if ((e.target as Element)?.closest?.("input, textarea, .ProseMirror")) return;
    e.preventDefault();
    cv.pasteCopies();
  });
  const download = (name: string, text: string, type: string) => {
    const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
  };
  take.addEventListener("click", () => {
    cv.commitDraft("esc");
    const r = take.getBoundingClientRect();
    const rect = (id: string) => cv.rectOf(id);
    showMenu(r.left, r.bottom + 4, [
      { label: ".canvas で書き出す", desc: "Obsidian などで開けます", action: () => download("webbing.canvas", toJsonCanvas(v, ROOT_ID, rect), "application/json") },
      { label: "箇条書き(.md)で書き出す", action: () => download("webbing.md", toOutlineText(v, ROOT_ID, rect), "text/markdown") },
    ]);
  });
  showPeople(c, me, cv, people);
  c.onReconnecting = (on) => on && toast("つながりが切れたので、つなぎ直しています…", 4000);
  c.onEnd = (st) => {
    const done = h("button", { class: "btn primary", text: "OK" });
    const box = h("div", { class: "modal" }, h("div", { class: "modal-title", text: st ? "共有が終わりました" : "つながりが切れました" }), h("p", { class: "muted small", text: "「持ち帰る」からボードを .canvas または .md で保存できます。" }), h("div", { class: "row-end" }, done));
    const back = h("div", { class: "backdrop" }, box);
    done.addEventListener("click", () => back.remove());
    cv.setPen({ on: false });
    (pen as HTMLButtonElement).disabled = true;
    cv.readOnly = true;
    document.body.append(back);
  };
}
