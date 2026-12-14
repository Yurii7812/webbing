// 共有の中継(開いた人の PC=アプリの中で動く)。
// - 画面(dist)をそのまま配る。招待の URL(https://〜.trycloudflare.com/#合言葉)をブラウザで開くと、アプリなしで入れる
// - 外からは Cloudflare の一時トンネル(cloudflared・アカウント不要)。同じ Wi-Fi の URL も出す
// - 最新の状態をここで持ち、あとから入った人にも渡す。終えると全員に「終わり」を送る
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const dns = require('dns');
const https = require('https');
const { WebSocketServer } = require('ws');

const PALETTE = ['#e5484d', '#f76b15', '#ffb224', '#30a46c', '#12a594', '#0090ff', '#6e56cf', '#d6409f'];
const WORDS = ['sora', 'umi', 'yama', 'hana', 'kaze', 'hoshi', 'mori', 'kawa', 'tsuki', 'yuki', 'ame', 'kumo', 'niji', 'hi', 'ki', 'ishi'];
function newCode() {
  const b = crypto.randomBytes(4);
  return `${WORDS[b[0] % 16]}-${WORDS[b[1] % 16]}-${String(b.readUInt16BE(2) % 10000).padStart(4, '0')}`;
}

/** ボードの状態に操作を入れる(画面側 src/core/session.ts の applyOps と同じ) */
function applyOps(s, ops) {
  for (const o of ops) {
    if (o.t === 'node') s.nodes[o.id] = o.md;
    else if (o.t === 'del') { delete s.nodes[o.id]; delete s.pos[o.id]; }
    else if (o.t === 'pos') s.pos[o.id] = { x: o.x, y: o.y, ...(o.w ? { w: o.w } : {}) };
    else if (o.t === 'unpos') delete s.pos[o.id];
    else if (o.t === 'strokes') s.strokes = o.list;
    else if (o.t === 'title') s.title = o.title;
  }
}

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return null;
}

async function downloadCloudflared(dest) {
  const a = process.arch === 'x64' ? 'amd64' : process.arch === 'arm64' ? 'arm64' : null;
  const asset = process.platform === 'linux' && a ? `cloudflared-linux-${a}`
    : process.platform === 'win32' && a === 'amd64' ? 'cloudflared-windows-amd64.exe' : null;
  if (!asset) throw new Error('この環境の cloudflared は自動では入れられません。手で入れてください');
  const res = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`cloudflared をダウンロードできませんでした(HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1024 * 1024) throw new Error('cloudflared のダウンロードが途中で切れました');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest + '.part', buf, { mode: 0o755 });
  fs.renameSync(dest + '.part', dest);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
/**
 * トンネルの URL が、外から本当に開けるようになるまで待つ。
 * cloudflared は URL を先に出すが、そのときはまだ名前(DNS)が引けないことが多い。
 * その間に相手が開くと「サイトにアクセスできません」になり、しかも「無い」という答えが
 * 相手のスマホや回線の側にしばらく残る(つなぎ直しても開けない)。だから使えるようになってから招待を見せる。
 * 確かめる側(この PC)の DNS の控えを汚さないよう、名前は公開 DNS(1.1.1.1 など)に直接聞く。
 */
async function waitReachable(url, ms = 60000) {
  const host = new URL(url).hostname;
  const r = new dns.promises.Resolver({ timeout: 4000, tries: 1 });
  r.setServers(['1.1.1.1', '8.8.8.8', '1.0.0.1']);
  const end = Date.now() + ms;
  let why = '';
  while (Date.now() < end) {
    let ip = null;
    try { ip = (await r.resolve4(host))[0]; }
    catch (e) {
      why = 'DNS ' + (e.code || e.message);
      // 公開 DNS に聞けない回線(UDP 53 が止められているなど)では、この PC の DNS で引く
      if (!/NOTFOUND|NODATA/.test(why)) { try { ip = (await dns.promises.lookup(host, { family: 4 })).address; } catch { /* 次へ */ } }
    }
    if (ip) {
      const status = await new Promise(ok => {
        const q = https.get({ host: ip, servername: host, headers: { host }, path: '/', timeout: 8000 }, res => { res.resume(); ok(res.statusCode); });
        q.on('timeout', () => q.destroy(new Error('timeout')));
        q.on('error', e => ok(e.code || e.message));
      });
      if (status === 200) return;
      why = 'HTTP ' + status;
    }
    await sleep(2000);
  }
  throw new Error('トンネルはできましたが、外から開けるようになりませんでした(' + why + ')');
}

function findCloudflared(binDir) {
  const exe = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
  const home = os.homedir();
  const list = [path.join(binDir, exe), path.join(home, '.local/bin', exe), path.join(home, 'bin', exe), '/usr/local/bin/' + exe, '/usr/bin/' + exe, '/opt/homebrew/bin/' + exe];
  for (const d of (process.env.PATH || '').split(path.delimiter)) if (d) list.push(path.join(d, exe));
  return list.find(f => fs.existsSync(f)) || null;
}

class ShareServer {
  constructor(binDir, webDir) {
    this.binDir = binDir; this.webDir = webDir;
    this.http = null; this.wss = null; this.tunnel = null; this.info = null;
    this.clients = new Set(); this.state = null; this.code = '';
  }

  async start(state) {
    if (this.info) return this.info;
    this.state = { title: String(state.title || ''), nodes: state.nodes || {}, pos: state.pos || {}, strokes: state.strokes || [] };
    this.code = newCode();
    const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/style.css': ['style.css', 'text/css; charset=utf-8'], '/icon.svg': ['icon.svg', 'image/svg+xml'] };
    const http_ = http.createServer((req, res) => {
      const f = FILES[(req.url || '/').split('?')[0]];
      if (!f) { res.writeHead(404); return res.end(); }
      fs.readFile(path.join(this.webDir, f[0]), (e, body) => {
        if (e) { res.writeHead(500); return res.end(); }
        res.writeHead(200, { 'content-type': f[1], 'cache-control': 'no-cache' });
        res.end(body);
      });
    });
    // Node の HTTP サーバーは、受け付けに 5 分（requestTimeout）の制限があり、つないだままの WebSocket まで切ることがある
    http_.requestTimeout = 0;
    const wss = new WebSocketServer({ server: http_, path: '/ws', maxPayload: 8 * 1024 * 1024 });
    wss.on('connection', ws => this.onConnection(ws));
    // 何もしないでいると、トンネル（Cloudflare）や途中の機械が「使われていない」と見て切る。25 秒ごとに合図を送る
    this.beat = setInterval(() => { for (const c of this.clients) if (c.ws.readyState === 1) { try { c.ws.ping(); } catch {} } }, 25000);
    await new Promise(ok => http_.listen(0, '0.0.0.0', ok));
    this.http = http_; this.wss = wss;
    const port = http_.address().port, lan = lanAddress();
    const info = { invite: null, lanInvite: lan ? `http://${lan}:${port}/#${this.code}` : null, local: `ws://127.0.0.1:${port}/ws`, code: this.code };
    this.port = port;
    this.info = info;
    await this.makeInvite();
    return info;
  }

  /** 外からの招待を作る。作ったばかりのトンネルは、混み合うと断られる(429)ので、何度かやり直す */
  async makeInvite() {
    const info = this.info;
    for (let k = 0; k < 4; k++) {
      try { info.invite = `${await this.openTunnel(this.port)}/#${this.code}`; delete info.tunnelError; return; }
      catch (e) { info.invite = null; info.tunnelError = e.message; if (!/429/.test(e.message) || !this.info) return; await sleep(8000); }
    }
  }

  /** 今の招待。トンネルが途中で止まっていたら作り直す(URL は変わる) */
  async current() {
    if (!this.info) return null;
    if (this.lost && !this.reopening) { this.lost = false; this.reopening = this.makeInvite().finally(() => { this.reopening = null; }); }
    if (this.reopening) await this.reopening;
    return this.info;
  }

  async openTunnel(port) {
    let cmd = findCloudflared(this.binDir);
    if (!cmd) { cmd = path.join(this.binDir, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared'); await downloadCloudflared(cmd); }
    if (this.tunnel) { try { this.tunnel.kill(); } catch {} }
    const p = spawn(cmd, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    this.tunnel = p;
    let up = false, url = null, last = '';
    // URL が出て、Cloudflare とのつながりが 1 本できる(Registered tunnel connection)まで待つ
    const url_ = await new Promise((ok, ng) => {
      let done = false, registered = false;
      const fin = (e, u) => { if (done) return; done = true; clearTimeout(t); if (e) { try { p.kill(); } catch {} ng(e); } else ok(u); };
      const t = setTimeout(() => fin(new Error(url ? 'Cloudflare とつながりませんでした' : 'トンネルの URL が出ませんでした(インターネットにつながっているか確かめてください)')), 45000);
      const look = b => {
        const s = b.toString();
        last = s.trim().split('\n').pop().slice(-160);
        const m = /https:\/\/[-a-z0-9]+\.trycloudflare\.com/.exec(s);
        if (m && !url) url = m[0];
        if (/Registered tunnel connection/i.test(s)) registered = true;
        if (url && registered) fin(null, url);
      };
      p.stdout.on('data', look); p.stderr.on('data', look);
      p.on('error', () => fin(new Error('cloudflared を起動できません')));
      p.on('exit', () => fin(new Error('cloudflared が止まりました: ' + last)));
    });
    // 使えるようになったあとで止まったら、招待を消す(次に「招待を見る」で作り直す)
    p.on('exit', () => {
      if (this.tunnel !== p || !up || !this.info) return;
      this.tunnel = null; this.lost = true; this.info.invite = null; this.info.tunnelError = 'トンネルが止まりました: ' + last;
      this.onChange?.(this.info);
      this.current().then(i => i && this.onChange?.(i));
    });
    try { await waitReachable(url_); }
    catch (e) { try { p.kill(); } catch {} throw e; }
    up = true;
    return url_;
  }

  onConnection(ws) {
    const c = { ws, person: null };
    this.clients.add(c);
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      if (!c.person) {
        if (m.t !== 'hello' || m.code !== this.code || !m.person) { ws.send(JSON.stringify({ t: 'denied' })); ws.close(); return; }
        const p = m.person;
        c.person = { pid: String(p.pid).slice(0, 40), name: String(p.name).slice(0, 40) || '?', color: this.freeColor(p.color), via: p.via === 'web' ? 'web' : 'app' };
        ws.send(JSON.stringify({ t: 'welcome', state: this.state, people: this.people(), me: c.person }));
        this.broadcast({ t: 'people', people: this.people() });
        return;
      }
      if (m.t === 'ops' && Array.isArray(m.ops)) { applyOps(this.state, m.ops); this.broadcast({ t: 'ops', ops: m.ops, from: c.person.pid }, c); }
      else if (m.t === 'cursor') this.broadcast({ t: 'cursor', pid: c.person.pid, x: m.x, y: m.y }, c);
    });
    ws.on('close', () => { this.clients.delete(c); if (c.person) this.broadcast({ t: 'people', people: this.people() }); });
  }
  /** 色は人ごとに重ならないようにする。希望の色が使われていたら、空いている色にする */
  freeColor(want) {
    const used = new Set(this.people().map(p => p.color.toLowerCase()));
    const w = /^#[0-9a-f]{6}$/i.test(String(want)) ? String(want).toLowerCase() : null;
    if (w && !used.has(w)) return w;
    return PALETTE.find(c => !used.has(c)) || '#888888';
  }
  people() { return [...this.clients].map(c => c.person).filter(Boolean); }
  broadcast(m, except) {
    const s = JSON.stringify(m);
    for (const c of this.clients) if (c !== except && c.person && c.ws.readyState === 1) c.ws.send(s);
  }

  async stop() {
    if (this.wss) this.broadcast({ t: 'end', state: this.state });
    await new Promise(r => setTimeout(r, 400));
    for (const c of this.clients) c.ws.close();
    this.clients.clear();
    if (this.wss) this.wss.close();
    if (this.http) { this.http.closeAllConnections?.(); this.http.close(); }
    if (this.beat) { clearInterval(this.beat); this.beat = null; }
    const tun = this.tunnel; this.info = null;
    if (tun) tun.kill();
    this.http = this.wss = this.tunnel = this.info = null; this.onChange = null;
  }
}

module.exports = { ShareServer, applyOps };
