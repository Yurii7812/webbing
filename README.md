# webbing

網目状に考えをつなぐボード。ブレストと同じ「方法」で、アプリがなくても紙やホワイトボードでできるが、アプリもある、という位置づけ。グループ化などの機能はなく、ノートと線だけ。

- BURESUTOと同じ Electron のデスクトップアプリ（Windows / Mac / Linux）。中身は静的なWebページなので、ブラウザでも動き、URLがあればスマホからも使える。
- ボードは「一覧」に溜まっていく（この端末のブラウザに保存）。
- 保存: 画像(PNG)・リンク・ファイル(.webbing)。画像にはQRコードが入り、画像の中にもデータが埋め込まれる。
  - その画像をwebbingで開く／QRをカメラで読む／リンクを開く → ボードが一覧に追加される。アプリ未導入の人もURLから入れる。
  - ボードが大きすぎるとQRは入らない（画像内のデータだけ）。メッセージアプリが画像を再圧縮すると埋め込みデータは消えるが、QRは残る。
- 操作: 空きをダブルクリックでノート追加 / ノート選択→右の＋からドラッグで線・新ノート / Tabで子ノート / Delete / Ctrl+Z。

## 入れる（貼り付け1行。git と Node.js が必要）

| OS | 貼り付けるもの |
| --- | --- |
| Linux・Mac（ターミナル） | `curl -fsSL https://raw.githubusercontent.com/Yurii7812/webbing/main/install/bootstrap.sh \| sh` |
| Windows（PowerShell） | `irm https://raw.githubusercontent.com/Yurii7812/webbing/main/install/bootstrap.ps1 \| iex` |

入れたあとは `webbing` で起動（メニューにも出る）。最新にするには同じ1行をもう一度、または `webbing --update`。

## 起動・ビルド
お試しで1回だけ起動するなら: `npx github:Yurii7812/webbing`

手元に取ってくる場合:
```
npm install
npm start        # 起動
npm run dist     # インストーラーを release/ に作る（自分のOS向け）
```
GitHub の Actions →「release」を手動実行するか、`v0.1.0` のようなタグを打つと、3OS分のインストーラーが作られる（タグのときは Releases に載る）。

## 公開（URLで開けるようにする場合）
GitHub Pages（Settings → Pages → main / root）を有効にすると、そのURLがそのまま共有用になる。

使用ライブラリ: qrcode-generator (MIT), jsQR (Apache-2.0)（`lib/`）
