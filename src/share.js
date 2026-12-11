// 閲覧専用の共有。押した間だけ、トークン付きの URL で一覧と写真を見せる。
// 外からは Cloudflare の一時トンネル（cloudflared・アカウント不要）。同じ Wi-Fi の URL も出す。
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', heic: 'image/heic', avif: 'image/avif' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function page(boards) {
  const cards = boards.map(b => `<a class="c" href="img/${b.id}" target="_blank"><img loading="lazy" src="img/${b.id}"><div class="t">${esc(b.title || '（題なし）')}</div>${b.note ? `<div class="n">${esc(b.note)}</div>` : ''}<div class="d">${esc(b.created.slice(0, 16).replace('T', ' '))}</div></a>`).join('');
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>webbing</title>
<style>body{margin:0;font:15px sans-serif;background:#fff;color:#111}h1{font-size:18px;margin:0;padding:12px 16px;border-bottom:1px solid #ddd}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;padding:16px}.c{color:inherit;text-decoration:none;border:1px solid #ddd;border-radius:6px;overflow:hidden}.c img{width:100%;display:block;aspect-ratio:4/3;object-fit:cover;background:#eee}.t{padding:6px 8px 0;font-weight:bold}.n{padding:2px 8px;color:#444;white-space:pre-wrap}.d{padding:2px 8px 8px;color:#888;font-size:12px}</style></head>
<body><h1>webbing（閲覧のみ・${boards.length} 枚）</h1><main>${cards || '<p>まだありません</p>'}</main></body></html>`;
}

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return null;
}

function findCloudflared(binDir) {
  const home = os.homedir();
  return [path.join(binDir, 'cloudflared'), path.join(home, '.local/bin/cloudflared'), path.join(home, 'bin/cloudflared'), '/usr/local/bin/cloudflared', '/usr/bin/cloudflared']
    .find(f => fs.existsSync(f)) || ((process.env.PATH || '').split(path.delimiter).map(d => path.join(d, 'cloudflared')).find(f => fs.existsSync(f)));
}

async function downloadCloudflared(dest) {
  const a = process.arch === 'x64' ? 'amd64' : process.arch === 'arm64' ? 'arm64' : null;
  if (process.platform !== 'linux' || !a) throw new Error('cloudflared を自動では入れられません。手で入れてください');
  const res = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${a}`, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error('cloudflared をダウンロードできませんでした（HTTP ' + res.status + '）');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1024 * 1024) throw new Error('cloudflared のダウンロードが途中で切れました');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest + '.part', buf, { mode: 0o755 });
  fs.renameSync(dest + '.part', dest);
}

function createShare(store, binDir) {
  let server = null, tunnel = null, info = null;

  async function openTunnel(port) {
    let cmd = findCloudflared(binDir);
    if (!cmd) { cmd = path.join(binDir, 'cloudflared'); await downloadCloudflared(cmd); }
    return new Promise((ok, ng) => {
      let done = false;
      const p = spawn(cmd, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
      tunnel = p;
      const fin = (e, u) => { if (done) return; done = true; clearTimeout(t); e ? ng(e) : ok(u); };
      const t = setTimeout(() => fin(new Error('トンネルの URL が出ませんでした（ネットにつながっているか確認）')), 30000);
      let last = '';
      const look = b => { last = b.toString().trim().split('\n').pop().slice(-160); const m = /https:\/\/[-a-z0-9]+\.trycloudflare\.com/.exec(b.toString()); if (m) fin(null, m[0]); };
      p.stdout.on('data', look); p.stderr.on('data', look);
      p.on('error', () => fin(new Error('cloudflared を起動できません')));
      p.on('exit', () => fin(new Error('cloudflared が止まりました: ' + last)));
    });
  }

  async function start() {
    if (info) return info;
    const token = crypto.randomBytes(12).toString('hex');
    server = http.createServer((req, res) => {
      const u = (req.url || '/').split('?')[0].split('/').filter(Boolean);
      if (u[0] !== token || req.method !== 'GET') { res.writeHead(404); return res.end(); }
      if (u.length === 1) {
        if (!(req.url || '').split('?')[0].endsWith('/')) { res.writeHead(302, { location: `/${token}/` }); return res.end(); }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(page(store.list()));
      }
      if (u[1] === 'img' && u[2]) {
        const b = store.list().find(x => x.id === u[2]);
        if (!b) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'content-type': MIME[path.extname(b.image).slice(1)] || 'application/octet-stream', 'cache-control': 'no-store' });
        return fs.createReadStream(b.image).pipe(res);
      }
      res.writeHead(404); res.end();
    });
    await new Promise(ok => server.listen(0, '0.0.0.0', ok));
    const port = server.address().port, lan = lanAddress();
    info = { url: null, lan: lan ? `http://${lan}:${port}/${token}/` : null };
    for (let k = 0; k < 4 && !info.url; k++) {
      try { info.url = (await openTunnel(port)) + `/${token}/`; }
      catch (e) { info.error = e.message; if (!/429/.test(e.message)) break; await new Promise(r => setTimeout(r, 8000)); }
    }
    if (info.url) delete info.error;
    return info;
  }

  function stop() {
    if (tunnel) { tunnel.kill(); tunnel = null; }
    if (server) { server.close(); server = null; }
    info = null;
  }

  return { start, stop, get info() { return info; } };
}

module.exports = { createShare };
