const $ = id => document.getElementById(id);
let boards = [], cur = null, saveTimer = null;

const fmt = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const url = f => 'file://' + encodeURI(f).replace(/#/g, '%23');

async function refresh() {
  boards = await window.webbing.list();
  $('count').textContent = boards.length ? boards.length + ' 枚' : '';
  $('empty').hidden = boards.length > 0;
  $('grid').replaceChildren(...boards.map(b => {
    const c = document.createElement('div'); c.className = 'card';
    const i = document.createElement('img'); i.src = url(b.image); i.loading = 'lazy';
    const t = document.createElement('div'); t.className = 't'; t.textContent = b.title || '（題なし）';
    const d = document.createElement('div'); d.className = 'd'; d.textContent = fmt(b.created);
    c.append(i, t, d); c.onclick = () => open(b.id); return c;
  }));
}

function open(id) {
  cur = boards.find(b => b.id === id); if (!cur) return;
  $('big').src = url(cur.image); $('title').value = cur.title; $('note').value = cur.note;
  $('view').hidden = false;
}
async function flush() {
  clearTimeout(saveTimer); saveTimer = null;
  if (cur) await window.webbing.update(cur.id, { title: $('title').value, note: $('note').value });
}
async function close() { await flush(); $('view').hidden = true; cur = null; await refresh(); }

$('title').oninput = $('note').oninput = () => { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500); };
$('close').onclick = close;
$('del').onclick = async () => {
  if (!cur || !confirm('このボードを削除しますか？（フォルダの .trash に残ります）')) return;
  clearTimeout(saveTimer); await window.webbing.remove(cur.id); cur = null; $('view').hidden = true; await $('share').onclick = async () => {
  $('sharebox').hidden = false; $('shareurl').value = ''; $('sharemsg').textContent = '準備中…（初回は少し時間がかかります）';
  const i = await window.webbing.shareStart();
  $('shareurl').value = i.url || i.lan || '';
  $('sharemsg').textContent = i.url ? '' : (i.error ? i.error + '。' : '') + (i.lan ? '同じ Wi-Fi の中だけで開けます。' : '');
};
$('sharecopy').onclick = () => { $('shareurl').select(); navigator.clipboard.writeText($('shareurl').value); };
$('sharestop').onclick = async () => { await window.webbing.shareStop(); $('sharebox').hidden = true; };
$('shareclose').onclick = () => { $('sharebox').hidden = true; };

refresh();
};
$('add').onclick = async () => { await window.webbing.pick(); await refresh(); };
$('folder').onclick = () => window.webbing.folder();
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('view').hidden) close(); });

async function addFiles(files) {
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    const ext = (f.name.match(/\.([a-z0-9]+)$/i) || [, f.type.split('/')[1]])[1];
    await window.webbing.add(new Uint8Array(await f.arrayBuffer()), ext, f.name.replace(/\.[^.]+$/, ''));
  }
  await $('share').onclick = async () => {
  $('sharebox').hidden = false; $('shareurl').value = ''; $('sharemsg').textContent = '準備中…（初回は少し時間がかかります）';
  const i = await window.webbing.shareStart();
  $('shareurl').value = i.url || i.lan || '';
  $('sharemsg').textContent = i.url ? '' : (i.error ? i.error + '。' : '') + (i.lan ? '同じ Wi-Fi の中だけで開けます。' : '');
};
$('sharecopy').onclick = () => { $('shareurl').select(); navigator.clipboard.writeText($('shareurl').value); };
$('sharestop').onclick = async () => { await window.webbing.shareStop(); $('sharebox').hidden = true; };
$('shareclose').onclick = () => { $('sharebox').hidden = true; };

refresh();
}
addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });
let depth = 0;
addEventListener('dragenter', e => { e.preventDefault(); depth++; $('drop').hidden = false; });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('drop').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); depth = 0; $('drop').hidden = true; addFiles([...e.dataTransfer.files]); });

$('share').onclick = async () => {
  $('sharebox').hidden = false; $('shareurl').value = ''; $('sharemsg').textContent = '準備中…（初回は少し時間がかかります）';
  const i = await window.webbing.shareStart();
  $('shareurl').value = i.url || i.lan || '';
  $('sharemsg').textContent = i.url ? '' : (i.error ? i.error + '。' : '') + (i.lan ? '同じ Wi-Fi の中だけで開けます。' : '');
};
$('sharecopy').onclick = () => { $('shareurl').select(); navigator.clipboard.writeText($('shareurl').value); };
$('sharestop').onclick = async () => { await window.webbing.shareStop(); $('sharebox').hidden = true; };
$('shareclose').onclick = () => { $('sharebox').hidden = true; };

refresh();
