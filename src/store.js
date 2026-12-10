// ボード = 写真1枚 + 題 + メモ。<dir>/<id>.<ext> と <dir>/<id>.json。消したものは <dir>/.trash へ退避する。
const fs = require('fs');
const path = require('path');

const IMG = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'avif']);

function stamp(d = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function cleanExt(ext) {
  const e = String(ext || 'png').toLowerCase().replace(/^\./, '').replace(/[^a-z0-9]/g, '');
  if (!IMG.has(e)) throw new Error('画像ではありません: ' + ext);
  return e === 'jpeg' ? 'jpg' : e;
}

function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const meta = id => path.join(dir, id + '.json');
  const checkId = id => { if (!/^\d{14}(-\d+)?$/.test(id)) throw new Error('不正なID'); return id; };

  function list() {
    const out = [];
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      try {
        const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        const image = path.join(dir, m.file);
        if (fs.existsSync(image)) out.push({ ...m, id: f.slice(0, -5), image });
      } catch { /* 壊れた json は飛ばす */ }
    }
    return out.sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : 0));
  }

  function add(bytes, ext, title = '') {
    const e = cleanExt(ext);
    const buf = Buffer.from(bytes);
    if (!buf.length) throw new Error('画像が空です');
    let id = stamp(), k = 0;
    while (fs.existsSync(meta(id))) id = stamp() + '-' + ++k;
    const file = id + '.' + e;
    fs.writeFileSync(path.join(dir, file), buf);
    const m = { file, title: String(title || ''), note: '', created: new Date().toISOString() };
    fs.writeFileSync(meta(id), JSON.stringify(m, null, 2) + '\n');
    return { ...m, id, image: path.join(dir, file) };
  }

  function update(id, patch) {
    checkId(id);
    const m = JSON.parse(fs.readFileSync(meta(id), 'utf8'));
    if (typeof patch.title === 'string') m.title = patch.title;
    if (typeof patch.note === 'string') m.note = patch.note;
    fs.writeFileSync(meta(id), JSON.stringify(m, null, 2) + '\n');
    return { ...m, id, image: path.join(dir, m.file) };
  }

  function remove(id) {
    checkId(id);
    const m = JSON.parse(fs.readFileSync(meta(id), 'utf8'));
    const trash = path.join(dir, '.trash');
    fs.mkdirSync(trash, { recursive: true });
    fs.renameSync(path.join(dir, m.file), path.join(trash, m.file));
    fs.renameSync(meta(id), path.join(trash, id + '.json'));
  }

  return { dir, list, add, update, remove };
}

module.exports = { createStore, IMG };
