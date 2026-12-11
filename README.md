# webbing

ブレスト(BURESUTO)の網目状のキャンバスから、PKM(ノート連携・タロット・紙・タスク・AI など)とグループを外して、**ボード一覧**と**画像(QR)での共有**を付けたもの。

- キャンバスは BURESUTO のものをそのまま使っている(文字を書く・線でつなぐ・色・ペン・整理・検索・戻る/やり直す)。グループ・ノート・枠・引用・タロット・添付は、メニューにもキーにも出ない。
- ボードは「⌂ 一覧」に溜まっていく(この端末の中に保存)。
- 保存: 画像(PNG)・リンク・ファイル(.webbing)・.canvas・箇条書き(.md)。画像にはQRが入り、画像の中にもデータが埋め込まれる。
  - その画像を webbing で開く / QRをカメラで読む / リンクを開く → 一覧に新しいボードとして追加される(今のボードは上書きしない)。
  - ボードが大きいとQRは入らない(画像内のデータだけ)。メッセージアプリが画像を再圧縮すると埋め込みデータは消えるが、QRは残る。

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
npm start        # まとめてから起動
npm run dist     # インストーラーを release/ に作る（自分のOS向け）
```
GitHub の Actions →「release」を手動実行するか、`v0.1.0` のようなタグを打つと、3OS分のインストーラーが作られる（タグのときは Releases に載る）。

## 公開(ブラウザで開けるようにする場合)
`npm run build` でできる `dist/` を、GitHub Pages などの静的ホスティングに置けばよい。そのURLが共有リンクのもとになる。

BURESUTO(Yurii7812/buresuto)のコードをもとにしている。
