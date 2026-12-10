const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { createStore } = require('../src/store');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webbing-'));
try {
  const s = createStore(dir);
  assert.deepStrictEqual(s.list(), []);
  const a = s.add(Buffer.from('PNG1'), 'png', '一枚目');
  const b = s.add(new Uint8Array([1, 2, 3]), '.JPEG');
  assert.notStrictEqual(a.id, b.id);
  assert(b.image.endsWith('.jpg') && fs.readFileSync(b.image).length === 3);
  assert.strictEqual(s.list().length, 2);
  s.update(a.id, { title: '会議', note: 'メモ' });
  assert.strictEqual(s.list().find(x => x.id === a.id).title, '会議');
  assert.throws(() => s.add(Buffer.from('x'), 'exe'), /画像ではありません/);
  assert.throws(() => s.add(Buffer.alloc(0), 'png'), /空/);
  assert.throws(() => s.remove('../x'), /不正/);
  s.remove(a.id);
  assert.strictEqual(s.list().length, 1);
  assert(fs.existsSync(path.join(dir, '.trash', a.id + '.json')));
  console.log('webbing store: ok');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
