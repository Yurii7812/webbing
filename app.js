/* webbing: 網目状に考えをつなぐボード。グループ化なし。画像(QR)・リンク・ファイルで共有 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const stage = $('stage'), world = $('world'), nodesEl = $('nodes'), linesEl = $('lines');
  const NW = 220, PAD = 12, LH = 22, MINH = 48;
  const BASE = [null, '#c4443a', '#c9761b', '#9a8a00', '#2f8a3e', '#0f8a8a', '#2f6fdb', '#7a4fd0'];
  const mix28 = h => '#' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.28 + 255 * 0.72).toString(16).padStart(2, '0')).join('');
  const COLORS = BASE.map(c => (c ? mix28(c) : '#ffffff')); // 画像・サムネイル用(ライトの見た目)
  const FONT = '15px "Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",system-ui,sans-serif';
  const KEY = 'webbing.v2', OLD = 'webbing.v1';
  let boards = [], curId = null;

  let board = { title: '', nodes: [], links: [] };
  let view = { x: 0, y: 0, k: 1 };
  let sel = { node: null, link: null };
  let seq = 0;
  const newId = () => 'n' + Date.now().toString(36) + (seq++).toString(36);
  const els = new Map();
  const byId = id => board.nodes.find(n => n.id === id);
  let undoS = [], redoS = [];
  let editing = null;

  // ---------- utilities ----------
  let toastT;
  function toast(msg, ms = 2800) {
    const t = $('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
  }
  const snap = () => JSON.stringify({ t: board.title, n: board.nodes, l: board.links });
  function restore(s) {
    const o = JSON.parse(s); board = { title: o.t, nodes: o.n, links: o.l };
    sel = { node: null, link: null }; $('title').value = board.title; renderAll(); persist();
  }
  function pushUndo(s = snap()) { undoS.push(s); if (undoS.length > 150) undoS.shift(); redoS = []; syncBtns(); }
  function undo() { if (editing) endEdit(true); if (!undoS.length) return; redoS.push(snap()); restore(undoS.pop()); syncBtns(); }
  function redo() { if (editing) endEdit(true); if (!redoS.length) return; undoS.push(snap()); restore(redoS.pop()); syncBtns(); }
  function syncBtns() { $('bUndo').disabled = !undoS.length; $('bRedo').disabled = !redoS.length; }

  let saveT;
  function saveNow() {
    const e = boards.find(b => b.id === curId);
    if (e) {
      const sig = snap();
      if (sig !== e.sig) { e.sig = sig; e.updated = Date.now(); }
      e.board = board; e.view = view; e.title = board.title;
    }
    try { localStorage.setItem(KEY, JSON.stringify({ cur: curId, boards: boards.map(({ sig, ...r }) => r) })); } catch (err) { /* 保存できなくても動く */ }
  }
  function persist() { clearTimeout(saveT); saveT = setTimeout(saveNow, 250); }
  addEventListener('pagehide', saveNow);

  // ---------- board list ----------
  const blank = () => ({ title: '', nodes: [], links: [] });
  function openBoard(id) {
    if (editing) endEdit(true);
    saveNow();
    const e = boards.find(b => b.id === id); if (!e) return;
    curId = id; board = e.board; view = e.view || { x: innerWidth / 2, y: innerHeight / 2, k: 1 };
    e.sig = snap(); undoS = []; redoS = []; sel = { node: null, link: null };
    $('title').value = board.title || ''; hideList(); renderAll(); applyView(); saveNow();
  }
  function pruneEmpty() { boards = boards.filter(b => b.id === curId || b.board.nodes.length || b.board.title); }
  function createBoard(b, v) {
    if (editing) endEdit(true);
    saveNow(); pruneEmpty();
    const id = 'b' + Date.now().toString(36) + (seq++).toString(36);
    boards.unshift({ id, title: b.title || '', updated: Date.now(), board: b, view: v });
    openBoard(id);
  }
  function thumb(b) {
    if (!b.nodes.length) return '<svg viewBox="0 0 10 5"></svg>';
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    b.nodes.forEach(n => { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + NW); y1 = Math.max(y1, n.y + 60); });
    const p = 30, m = new Map(b.nodes.map(n => [n.id, n]));
    let g = '';
    for (const [a, c] of b.links) { const A = m.get(a), C = m.get(c); if (A && C) g += `<line x1="${A.x + NW / 2}" y1="${A.y + 30}" x2="${C.x + NW / 2}" y2="${C.y + 30}" stroke="#8f8f8a" stroke-width="5"/>`; }
    for (const n of b.nodes) g += `<rect x="${n.x}" y="${n.y}" width="${NW}" height="60" rx="14" fill="${COLORS[n.c] || COLORS[0]}" stroke="#8f8f8a" stroke-width="4"/>`;
    return `<svg viewBox="${x0 - p} ${y0 - p} ${x1 - x0 + p * 2} ${y1 - y0 + p * 2}" preserveAspectRatio="xMidYMid meet">${g}</svg>`;
  }
  const fmtDate = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function showList() {
    if (editing) endEdit(true);
    saveNow(); hideMenu();
    const box = $('cards'); box.textContent = '';
    [...boards].sort((a, b) => b.updated - a.updated).forEach(e => {
      const c = document.createElement('div'); c.className = 'card' + (e.id === curId ? ' cur' : '');
      c.innerHTML = thumb(e.board) + '<div class="meta"><div class="nm"></div><div class="sub"></div></div><button class="x" title="このボードを消す">✕</button>';
      c.querySelector('.nm').textContent = e.board.title || '（名前なし）';
      c.querySelector('.sub').textContent = `${e.board.nodes.length}ノート ・ ${fmtDate(e.updated)}`;
      c.onclick = ev => {
        if (ev.target.closest('.x')) {
          if (confirm(`「${e.board.title || '名前なし'}」を消しますか？（元に戻せません）`)) {
            boards = boards.filter(b => b.id !== e.id);
            if (!boards.length) boards.push({ id: 'b' + Date.now().toString(36), title: '', updated: Date.now(), board: blank(), view: null });
            if (e.id === curId) { curId = boards[0].id; board = boards[0].board; view = boards[0].view || view; undoS = []; redoS = []; $('title').value = board.title || ''; renderAll(); applyView(); }
            saveNow(); showList();
          }
        } else openBoard(e.id);
      };
      box.appendChild(c);
    });
    $('list').hidden = false;
  }
  function hideList() { $('list').hidden = true; }
  $('bList').onclick = showList;
  $('lNew').onclick = () => newBoard();
  $('lOpen').onclick = e => { e.stopPropagation(); showMenu('open', openItems()); };

  // ---------- view ----------
  function applyView() { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; persist(); }
  const TOP = 42; // 上のバーの高さ(ボード領域は画面の TOP px 下から)
  const toWorld = (cx, cy) => ({ x: (cx - view.x) / view.k, y: (cy - TOP - view.y) / view.k });
  function zoomAt(cx, cy, factor) {
    cy -= TOP;
    const k = Math.min(2.5, Math.max(0.15, view.k * factor)), f = k / view.k;
    view.x = cx - (cx - view.x) * f; view.y = cy - (cy - view.y) * f; view.k = k; applyView();
  }
  const rectOf = n => ({ x: n.x, y: n.y, w: NW, h: (els.get(n.id)?.offsetHeight) || MINH });
  function fit() {
    if (!board.nodes.length) { view = { x: innerWidth / 2, y: innerHeight / 2, k: 1 }; applyView(); return; }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    board.nodes.forEach(n => { const r = rectOf(n); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); });
    const top = 24, bottom = 24, side = 24, w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
    const k = Math.min(1.2, Math.max(0.15, Math.min((innerWidth - side * 2) / w, (innerHeight - TOP - top - bottom) / h)));
    view.k = k; view.x = (innerWidth - w * k) / 2 - x0 * k; view.y = top + (innerHeight - TOP - top - bottom - h * k) / 2 - y0 * k; applyView();
  }

  // ---------- render ----------
  function mkEl(n) {
    const e = document.createElement('div');
    e.className = 'node'; e.dataset.id = n.id;
    e.innerHTML = '<div class="t"></div><div class="hd" title="ここから線を引く">＋</div>';
    nodesEl.appendChild(e); els.set(n.id, e); return e;
  }
  function renderNode(n) {
    const e = els.get(n.id) || mkEl(n);
    e.style.left = n.x + 'px'; e.style.top = n.y + 'px'; e.dataset.c = n.c || 0;
    e.classList.toggle('sel', sel.node === n.id);
    const t = e.firstChild; if (!(editing && editing.id === n.id)) t.textContent = n.text;
    e.classList.toggle('empty', !n.text);
  }
  function renderAll() {
    const ids = new Set(board.nodes.map(n => n.id));
    for (const [id, e] of els) if (!ids.has(id)) { e.remove(); els.delete(id); }
    board.nodes.forEach(renderNode);
    drawLinks(); syncBtns();
  }
  function edgePoint(r, px, py) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = px - cx, dy = py - cy;
    if (!dx && !dy) return [cx, cy];
    const s = Math.min(dx ? (r.w / 2) / Math.abs(dx) : Infinity, dy ? (r.h / 2) / Math.abs(dy) : Infinity);
    return [cx + dx * s, cy + dy * s];
  }
  function segment(ra, rb) {
    const ca = [ra.x + ra.w / 2, ra.y + ra.h / 2], cb = [rb.x + rb.w / 2, rb.y + rb.h / 2];
    return [edgePoint(ra, cb[0], cb[1]), edgePoint(rb, ca[0], ca[1])];
  }
  const NS = 'http://www.w3.org/2000/svg';
  let rubber = null, raf = 0;
  function drawLinks() {
    cancelAnimationFrame(raf);
    linesEl.textContent = '';
    for (const [a, b] of board.links) {
      const na = byId(a), nb = byId(b); if (!na || !nb) continue;
      const [p, q] = segment(rectOf(na), rectOf(nb));
      const d = `M${p[0]},${p[1]} L${q[0]},${q[1]}`;
      const g = document.createElementNS(NS, 'g'); g.dataset.k = a + '|' + b;
      if (sel.link === a + '|' + b) g.classList.add('sel');
      const vis = document.createElementNS(NS, 'path'); vis.setAttribute('d', d); vis.setAttribute('class', 'ln');
      const hit = document.createElementNS(NS, 'path'); hit.setAttribute('d', d); hit.setAttribute('class', 'hit');
      g.append(vis, hit); linesEl.appendChild(g);
    }
    if (rubber) {
      const na = byId(rubber.from); if (na) {
        const r = rectOf(na), p = edgePoint(r, rubber.x, rubber.y);
        const pa = document.createElementNS(NS, 'path'); pa.setAttribute('class', 'rubber');
        pa.setAttribute('d', `M${p[0]},${p[1]} L${rubber.x},${rubber.y}`); linesEl.appendChild(pa);
      }
    }
  }
  const redrawSoon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(drawLinks); };

  // ---------- model ops ----------
  function select(nodeId, linkKey = null) {
    sel = { node: nodeId, link: linkKey };
    board.nodes.forEach(renderNode); drawLinks();
  }
  function addNode(x, y, opts = {}) {
    pushUndo();
    const n = { id: newId(), x: Math.round(x), y: Math.round(y), text: opts.text || '', c: opts.c || 0 };
    board.nodes.push(n);
    if (opts.from) board.links.push([opts.from, n.id]);
    select(n.id); persist();
    return n;
  }
  function addChild(parent) {
    const kids = board.links.filter(l => l[0] === parent.id).length;
    const n = addNode(parent.x + NW + 70, parent.y + kids * 76, { from: parent.id, c: parent.c });
    return n;
  }
  function addLink(a, b) {
    if (a === b) return false;
    if (board.links.some(l => (l[0] === a && l[1] === b) || (l[0] === b && l[1] === a))) { toast('もうつながっています'); return false; }
    pushUndo(); board.links.push([a, b]); drawLinks(); persist(); return true;
  }
  function removeSelection() {
    if (sel.node) {
      pushUndo(); const id = sel.node;
      board.nodes = board.nodes.filter(n => n.id !== id);
      board.links = board.links.filter(l => l[0] !== id && l[1] !== id);
      sel = { node: null, link: null }; renderAll(); persist();
    } else if (sel.link) {
      pushUndo(); board.links = board.links.filter(l => l[0] + '|' + l[1] !== sel.link);
      sel = { node: null, link: null }; drawLinks(); persist();
    } else toast('消すものを選んでください');
  }

  // ---------- editing ----------
  function startEdit(id) {
    if (editing && editing.id === id) return;
    endEdit(true);
    const n = byId(id), e = els.get(id); if (!n || !e) return;
    const t = e.firstChild;
    editing = { id, before: snap(), orig: n.text, fresh: !n.text, undoLen: undoS.length };
    e.classList.add('editing');
    try { t.contentEditable = 'plaintext-only'; } catch (err) { /* fallthrough */ }
    if (t.contentEditable !== 'plaintext-only') t.contentEditable = 'true';
    t.focus();
    const r = document.createRange(); r.selectNodeContents(t); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    t.onkeydown = ev => {
      if (ev.key === 'Escape') { ev.preventDefault(); endEdit(false); stage.focus(); }
      else if ((ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey))) { ev.preventDefault(); endEdit(true); stage.focus(); }
      else if (ev.key === 'Tab') { ev.preventDefault(); const nn = byId(id); endEdit(true); if (nn && byId(id)) startEdit(addChild(nn).id); }
      ev.stopPropagation();
    };
    t.onblur = () => { if (editing && editing.id === id) endEdit(true); };
    t.oninput = redrawSoon;
  }
  function endEdit(commit) {
    if (!editing) return;
    const { id, before, orig, fresh, undoLen } = editing; editing = null;
    const n = byId(id), e = els.get(id); if (!n || !e) return;
    const t = e.firstChild; t.onblur = null; t.onkeydown = null; t.oninput = null;
    const text = commit ? t.innerText.replace(/ /g, ' ').replace(/\n+$/, '') : orig;
    t.contentEditable = 'false'; e.classList.remove('editing');
    if (fresh && !text) { // 空のまま閉じた新しいノートは作らなかったことにする
      board.nodes = board.nodes.filter(x => x.id !== id); board.links = board.links.filter(l => l[0] !== id && l[1] !== id);
      if (undoS.length === undoLen + 1) undoS.pop();
      sel = { node: null, link: null }; renderAll(); persist(); return;
    }
    if (commit && text !== orig) { if (!(fresh && undoS.length > undoLen)) pushUndo(before); n.text = text; persist(); }
    renderNode(n); drawLinks();
  }

  // ---------- pointer interaction ----------
  const ptrs = new Map();
  let drag = null, pinch = null, lastTap = { t: 0, x: 0, y: 0, id: null };
  stage.addEventListener('pointerdown', e => {
    hideMenu();
    const inEdit = e.target.closest('.node.editing');
    if (inEdit) return;
    if (editing) endEdit(true);
    stage.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { startPinch(); return; }
    if (ptrs.size > 2) return;
    const nodeEl = e.target.closest('.node'), hd = e.target.closest('.hd'), hit = e.target.closest('path.hit');
    if (hd && nodeEl) {
      const w = toWorld(e.clientX, e.clientY);
      drag = { type: 'link', from: nodeEl.dataset.id, moved: false, sx: e.clientX, sy: e.clientY };
      rubber = { from: nodeEl.dataset.id, x: w.x, y: w.y };
    } else if (nodeEl) {
      const n = byId(nodeEl.dataset.id);
      if (sel.node !== n.id) select(n.id);
      drag = { type: 'node', id: n.id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false, undo: snap() };
    } else if (hit) {
      select(null, hit.parentNode.dataset.k); drag = { type: 'none' };
    } else {
      drag = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
      stage.classList.add('panning');
    }
    e.preventDefault();
  });
  stage.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch) { movePinch(); return; }
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.type === 'pan' && drag.moved) { view.x = drag.vx + dx; view.y = drag.vy + dy; applyView(); }
    else if (drag.type === 'node' && drag.moved) {
      const n = byId(drag.id); n.x = Math.round(drag.ox + dx / view.k); n.y = Math.round(drag.oy + dy / view.k);
      const el = els.get(n.id); el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; redrawSoon();
    } else if (drag.type === 'link') {
      const w = toWorld(e.clientX, e.clientY); rubber.x = w.x; rubber.y = w.y; redrawSoon();
      document.querySelectorAll('.node.drop').forEach(x => x.classList.remove('drop'));
      const t = nodeUnder(e); if (t && t.dataset.id !== drag.from) t.classList.add('drop');
    }
  });
  const nodeUnder = e => (document.elementFromPoint(e.clientX, e.clientY) || document.body).closest('.node');
  function endPointer(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (pinch) { if (ptrs.size < 2) { pinch = null; drag = null; } return; }
    const d = drag; drag = null; stage.classList.remove('panning');
    document.querySelectorAll('.node.drop').forEach(x => x.classList.remove('drop'));
    if (!d) return;
    const now = Date.now();
    if (d.type === 'node') {
      if (d.moved) { if (e.type === 'pointerup') { pushUndo(d.undo); persist(); } else { const n = byId(d.id); n.x = d.ox; n.y = d.oy; renderNode(n); drawLinks(); } }
      else if (now - lastTap.t < 380 && lastTap.id === d.id) { lastTap.t = 0; startEdit(d.id); }
      else lastTap = { t: now, x: e.clientX, y: e.clientY, id: d.id };
    } else if (d.type === 'link') {
      rubber = null;
      if (e.type === 'pointerup' && d.moved) {
        const t = nodeUnder(e);
        if (t && t.dataset.id !== d.from) addLink(d.from, t.dataset.id);
        else if (!t) {
          const src = byId(d.from), w = toWorld(e.clientX, e.clientY), sc = src.x + NW / 2;
          const n = addNode(w.x >= sc ? w.x : w.x - NW, w.y - 24, { from: src.id, c: src.c }); startEdit(n.id); return;
        }
      }
      drawLinks();
    } else if (d.type === 'pan' && !d.moved && e.type === 'pointerup') {
      if (now - lastTap.t < 380 && !lastTap.id && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        lastTap.t = 0; const w = toWorld(e.clientX, e.clientY); const n = addNode(w.x - NW / 2, w.y - 24); startEdit(n.id);
      } else { lastTap = { t: now, x: e.clientX, y: e.clientY, id: null }; if (sel.node || sel.link) select(null); }
    }
  }
  stage.addEventListener('pointerup', endPointer);
  stage.addEventListener('pointercancel', endPointer);
  stage.addEventListener('dblclick', e => { const n = e.target.closest('.node'); if (n && !n.classList.contains('editing')) startEdit(n.dataset.id); });
  stage.addEventListener('contextmenu', e => { if (!e.target.closest('.node.editing')) e.preventDefault(); });

  function startPinch() {
    drag = null; rubber = null; stage.classList.remove('panning');
    const [a, b] = [...ptrs.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 - TOP, v: { ...view } };
  }
  function movePinch() {
    const [a, b] = [...ptrs.values()]; if (!b) return;
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2 - TOP;
    const k = Math.min(2.5, Math.max(0.15, pinch.v.k * d / pinch.d)), f = k / pinch.v.k;
    view.k = k; view.x = cx - (pinch.cx - pinch.v.x) * f; view.y = cy - (pinch.cy - pinch.v.y) * f; applyView();
  }
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    const mouse = e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50 && !e.ctrlKey;
    if (e.ctrlKey || mouse) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    else { view.x -= e.deltaX; view.y -= e.deltaY; applyView(); }
  }, { passive: false });

  // ---------- keyboard ----------
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input,textarea,dialog')) return;
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (sel.node || sel.link) { e.preventDefault(); removeSelection(); } }
    else if (e.key === 'Enter' && sel.node) { e.preventDefault(); startEdit(sel.node); }
    else if (e.key === 'Tab' && sel.node) { e.preventDefault(); startEdit(addChild(byId(sel.node)).id); }
    else if (e.key === 'Escape') { hideMenu(); select(null); }
    else if (e.key === '+' || e.key === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1.2);
    else if (e.key === '-') zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.2);
  });

  // ---------- toolbar ----------
  $('bAdd').onclick = () => {
    if (sel.node) { startEdit(addChild(byId(sel.node)).id); return; }
    const w = toWorld(innerWidth / 2, innerHeight / 2 - 30);
    startEdit(addNode(w.x - NW / 2 + (Math.random() * 40 - 20), w.y - 24 + (Math.random() * 40 - 20)).id);
  };
  $('bColor').onclick = () => {
    const n = sel.node && byId(sel.node); if (!n) { toast('色を変えるノートを選んでください'); return; }
    pushUndo(); n.c = (n.c + 1) % COLORS.length; renderNode(n); persist();
  };
  $('bDel').onclick = removeSelection;
  $('bUndo').onclick = undo; $('bRedo').onclick = redo; $('bFit').onclick = fit;
  $('title').addEventListener('input', e => { board.title = e.target.value; persist(); });
  $('title').addEventListener('keydown', e => { if (e.key === 'Enter') { e.target.blur(); } });

  // ---------- menus ----------
  const menu = $('menu'); let menuFor = null;
  function hideMenu() { menu.hidden = true; menuFor = null; }
  function showMenu(which, items) {
    if (menuFor === which) { hideMenu(); return; }
    menu.textContent = ''; menuFor = which;
    items.filter(Boolean).forEach(([label, sub, fn]) => {
      const b = document.createElement('button'); b.setAttribute('role', 'menuitem');
      b.append(label); if (sub) { const s = document.createElement('small'); s.textContent = sub; b.appendChild(s); }
      b.onclick = () => { hideMenu(); fn(); }; menu.appendChild(b);
    });
    menu.hidden = false;
  }
  $('bSave').onclick = e => { e.stopPropagation(); showMenu('save', [
    ['画像で保存（PNG・QRつき）', '画像の中にボードが入ります。読み取ると取り込めます', exportPng],
    ['リンクをコピー', 'アプリが無くてもブラウザで開けます', copyLink],
    ['ファイルで保存（.webbing）', 'データだけのファイル', exportFile],
    ['新しいボード', '一覧に追加されます', newBoard],
  ]); };
  const openItems = () => [
    ['ファイル・画像を選ぶ…', 'QRつきの画像、.webbing、.json（一覧に追加）', () => $('file').click()],
    ['カメラでQRを読む', '画面や紙のQRをその場で取り込む', openCamera],
    ['リンクや文字を貼り付ける', '共有されたリンクを貼る', pasteDialog],
  ];
  $('bOpen').onclick = e => { e.stopPropagation(); showMenu('open', openItems()); };
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !e.target.closest('#menu,#bSave,#bOpen,#lOpen')) hideMenu(); }, true);

  // ---------- export ----------
  const safeName = () => (board.title || 'webbing').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'webbing';
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function exportFile() {
    const o = JSON.stringify(window.WB ? await compactOf() : {});
    download(new Blob([o], { type: 'application/json' }), safeName() + '.webbing');
    toast('ファイルを保存しました');
  }
  async function compactOf() { return WB.toCompact(board); }
  async function copyLink() {
    if (!board.nodes.length) { toast('ボードが空です'); return; }
    const url = WB.shareUrl(await WB.pack(board));
    try { await navigator.clipboard.writeText(url); toast('リンクをコピーしました（アプリなしでブラウザで開けます）'); }
    catch (e) { textDialog('このリンクをコピーしてください', url, true); }
  }
  function wrapLines(ctx, text, maxW) {
    const out = [];
    for (const para of String(text).split('\n')) {
      let cur = '';
      for (const ch of [...para]) { if (cur && ctx.measureText(cur + ch).width > maxW) { out.push(cur); cur = ch; } else cur += ch; }
      out.push(cur);
    }
    return out;
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  async function renderBoardPng(packed) {
    const S = 2, m = document.createElement('canvas').getContext('2d'); m.font = FONT;
    const items = board.nodes.map(n => { const lines = wrapLines(m, n.text, NW - PAD * 2); return { n, lines, h: Math.max(MINH, lines.length * LH + PAD * 2) }; });
    const rects = new Map(items.map(i => [i.n.id, { x: i.n.x, y: i.n.y, w: NW, h: i.h }]));
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    rects.forEach(r => { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); });
    if (!rects.size) { x0 = y0 = 0; x1 = y1 = 200; }
    const url = packed ? WB.shareUrl(packed) : '', qr = url && WB.qrFits(url) ? WB.makeQr(url) : null;
    const cnt = qr ? qr.getModuleCount() : 0, quiet = 4, cell = qr ? Math.max(3, Math.min(6, Math.floor(640 / (cnt + quiet * 2)))) : 0;
    const qs = qr ? (cnt + quiet * 2) * cell : 0;
    const margin = 48, titleH = 56, W = Math.max(720, Math.ceil(x1 - x0) + margin * 2);
    const boardH = Math.ceil(y1 - y0) + margin + titleH, footH = qr ? qs + 74 : 64, H = boardH + footH;
    const c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
    const ctx = c.getContext('2d'); ctx.scale(S, S);
    ctx.fillStyle = '#f6f6f4'; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'top'; ctx.fillStyle = '#1f1f1f'; ctx.font = '700 22px ' + FONT.split('px ')[1];
    ctx.fillText(board.title || 'webbing', margin, 18);
    const ox = margin + (W - margin * 2 - (x1 - x0)) / 2 - x0, oy = titleH - y0;
    ctx.strokeStyle = '#8f8f8a'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    for (const [a, b] of board.links) {
      const ra = rects.get(a), rb = rects.get(b); if (!ra || !rb) continue;
      const [p, q] = segment(ra, rb); ctx.beginPath(); ctx.moveTo(p[0] + ox, p[1] + oy); ctx.lineTo(q[0] + ox, q[1] + oy); ctx.stroke();
    }
    ctx.font = FONT;
    for (const it of items) {
      const r = rects.get(it.n.id);
      roundRect(ctx, r.x + ox, r.y + oy, r.w, r.h, 8); ctx.fillStyle = COLORS[it.n.c] || COLORS[0]; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = '#e2e2de'; ctx.stroke();
      ctx.fillStyle = '#1f1f1f'; it.lines.forEach((ln, i) => ctx.fillText(ln, r.x + ox + PAD, r.y + oy + PAD + i * LH + 3));
    }
    const fy = boardH;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, fy, W, footH);
    ctx.fillStyle = '#6d6a62'; ctx.font = '14px ' + FONT.split('px ')[1]; ctx.textAlign = 'center';
    if (qr) {
      const qx = (W - qs) / 2, qy = fy + 14;
      ctx.fillStyle = '#fff'; ctx.fillRect(qx, qy, qs, qs); ctx.fillStyle = '#000';
      for (let r = 0; r < cnt; r++) for (let q = 0; q < cnt; q++) if (qr.isDark(r, q)) ctx.fillRect(qx + (q + quiet) * cell, qy + (r + quiet) * cell, cell, cell);
      ctx.fillStyle = '#6d6a62'; ctx.fillText('webbing — このQRをスマホで読むと、このボードが開きます（アプリ不要）', W / 2, qy + qs + 10);
    } else ctx.fillText('webbing — ボードが大きいのでQRは入っていません（この画像には、読み込めるデータが入っています）', W / 2, fy + 22);
    return c;
  }
  async function exportPng() {
    if (!board.nodes.length) { toast('ボードが空です'); return; }
    const packed = await WB.pack(board);
    const canvas = await renderBoardPng(packed);
    const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
    const png = WB.embedInPng(new Uint8Array(await blob.arrayBuffer()), packed);
    download(new Blob([png], { type: 'image/png' }), safeName() + '.png');
    toast(WB.qrFits(WB.shareUrl(packed)) ? '画像を保存しました（QRつき）' : '画像を保存しました（大きいボードなのでQRは無し。この画像を開くと読み込めます）', 4200);
  }
  window.__wbExport = async () => { const p = await WB.pack(board); const c = await renderBoardPng(p); const b = await new Promise(ok => c.toBlob(ok, 'image/png')); return { png: WB.embedInPng(new Uint8Array(await b.arrayBuffer()), p), plain: new Uint8Array(await b.arrayBuffer()), url: WB.shareUrl(p) }; };

  // ---------- import ----------
  async function applyBoard(b, note) {
    createBoard(b, null); fit();
    toast(note || 'ボード一覧に追加しました', 3500);
  }
  async function importPacked(packed, from) {
    try { await applyBoard(await WB.unpack(packed, newId)); }
    catch (e) { toast(e.message || '読み込めませんでした'); }
  }
  async function decodeImage(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0, c.width, c.height);
    let text = WB.readQrFromImageData(ctx.getImageData(0, 0, c.width, c.height));
    if (!text && scale === 1) return null;
    return text;
  }
  async function importFile(file) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (WB.isPng(bytes)) {
        let packed = WB.readFromPng(bytes);
        if (!packed) { const t = await decodeImage(file); packed = t && WB.packedFromText(t); }
        if (!packed) { toast('この画像には webbing のデータもQRも見つかりませんでした'); return; }
        return importPacked(packed);
      }
      if (/^image\//.test(file.type)) {
        const t = await decodeImage(file), packed = t && WB.packedFromText(t);
        if (!packed) { toast('この画像にwebbing のQRが見つかりませんでした'); return; }
        return importPacked(packed);
      }
      const text = new TextDecoder().decode(bytes), p = WB.packedFromText(text);
      if (p) return importPacked(p);
      await applyBoard(WB.fromCompact(JSON.parse(text), newId));
    } catch (e) { toast('読み込めませんでした: ' + (e.message || e)); }
  }
  $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); };
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (f) importFile(f); });
  addEventListener('paste', e => {
    if (e.target.closest && e.target.closest('input,textarea,[contenteditable]')) return;
    const f = [...(e.clipboardData?.files || [])][0]; if (f) { importFile(f); return; }
    const p = WB.packedFromText(e.clipboardData?.getData('text')); if (p) importPacked(p);
  });
  function newBoard() {
    createBoard(blank(), { x: innerWidth / 2, y: (innerHeight - TOP) / 2, k: 1 });
    toast('新しいボードです。「☰ 一覧」でボードの一覧に戻れます');
  }

  // ---------- dialogs ----------
  const dlg = $('dlg');
  function textDialog(text, value, readonly, onOk) {
    $('dlgText').textContent = text; const ta = $('dlgInput'); ta.value = value || ''; ta.readOnly = !!readonly;
    dlg.onclose = () => { if (dlg.returnValue === 'ok' && onOk) onOk(ta.value); };
    dlg.showModal(); ta.focus(); if (readonly) ta.select();
  }
  function pasteDialog() { textDialog('共有されたリンクを貼り付けてください', '', false, v => { const p = WB.packedFromText(v); p ? importPacked(p) : toast('webbing のリンクではありません'); }); }

  // ---------- camera ----------
  let camStream = null, camRun = false;
  async function openCamera() {
    const d = $('cam'), v = $('camVideo');
    try { camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
    catch (e) { toast('カメラが使えません（許可されているか確認してください）'); return; }
    v.srcObject = camStream; await v.play().catch(() => {}); d.showModal(); camRun = true;
    const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
    const loop = () => {
      if (!camRun) return;
      if (v.videoWidth) {
        const s = Math.min(1, 720 / v.videoWidth); c.width = v.videoWidth * s; c.height = v.videoHeight * s;
        ctx.drawImage(v, 0, 0, c.width, c.height);
        const t = WB.readQrFromImageData(ctx.getImageData(0, 0, c.width, c.height)), p = t && WB.packedFromText(t);
        if (p) { closeCamera(); importPacked(p); return; }
      }
      setTimeout(loop, 120);
    };
    loop();
  }
  function closeCamera() { camRun = false; camStream?.getTracks().forEach(t => t.stop()); camStream = null; const d = $('cam'); if (d.open) d.close(); }
  $('camClose').onclick = closeCamera; $('cam').addEventListener('close', closeCamera);

  // ---------- theme ----------
  function setTheme(t) { document.documentElement.dataset.theme = t; try { localStorage.setItem('webbing.theme', t); } catch (e) { /* ignore */ } }
  setTheme((() => { try { return localStorage.getItem('webbing.theme'); } catch (e) { return null; } })() || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  $('bTheme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

  // ---------- start ----------
  async function start() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY));
      if (o && Array.isArray(o.boards)) { boards = o.boards.filter(b => b && b.board && Array.isArray(b.board.nodes)); curId = o.cur; }
    } catch (e) { /* 初回 */ }
    if (!boards.length) {
      try { // v1(ボード1つ)からの引き継ぎ
        const o = JSON.parse(localStorage.getItem(OLD));
        if (o && o.board && Array.isArray(o.board.nodes)) boards.push({ id: 'b' + Date.now().toString(36), title: o.board.title || '', updated: Date.now(), board: o.board, view: o.view });
      } catch (e) { /* なし */ }
    }
    if (!boards.length) {
      const a = { id: newId(), x: -110, y: -150, text: 'ダブルタップ（クリック）で\nノートを足せます', c: 3 };
      const b = { id: newId(), x: 190, y: -40, text: 'ノートを選ぶと右に ＋ が出ます。そこから別のノートへドラッグすると線が引けます', c: 6 };
      const c = { id: newId(), x: -110, y: 110, text: '「保存」→ 画像にすると、QRが入ります。スマホのカメラで読むだけで、アプリ無しで開けます', c: 4 };
      boards.push({ id: 'b' + Date.now().toString(36), title: 'はじめてのボード', updated: Date.now(), board: { title: 'はじめてのボード', nodes: [a, b, c], links: [[a.id, b.id], [a.id, c.id]] }, view: { x: innerWidth / 2, y: (innerHeight - TOP) / 2 - 20, k: 1 } });
    }
    if (!boards.some(b => b.id === curId)) curId = boards[0].id;
    { const cur = boards.find(b => b.id === curId); board = cur.board; if (cur.view) view = cur.view; } // 起動直後の保存で上書きされないように
    openBoard(curId);
    const h = location.hash.match(/[#&]d=([A-Za-z0-9_-]+)/);
    if (h) { history.replaceState(null, '', location.pathname + location.search); await importPacked(h[1]); }
    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  addEventListener('hashchange', () => { const h = location.hash.match(/[#&]d=([A-Za-z0-9_-]+)/); if (h) { history.replaceState(null, '', location.pathname + location.search); importPacked(h[1]); } });
  addEventListener('resize', () => drawLinks());
  window.webbing = { get boards() { return boards; }, showList, newBoard, get board() { return board; }, get view() { return view; }, importFile, fit, select, addNode, addLink, startEdit, endEdit };
  start();
})();
