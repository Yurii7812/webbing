#!/bin/sh
# 使い方: sh install.sh   （npm install のあと、メニューと ~/.local/bin/webbing を作る）
set -e
here=$(cd "$(dirname "$0")" && pwd)
cd "$here" && nice npm install --no-audit --no-fund
mkdir -p "$HOME/.local/bin" "$HOME/.local/share/applications"
ln -sf "$here/bin/webbing" "$HOME/.local/bin/webbing"
cat > "$HOME/.local/share/applications/webbing.desktop" <<D
[Desktop Entry]
Type=Application
Name=webbing
Comment=ボードの写真を保存して一覧で見る
Exec=$here/bin/webbing
Terminal=false
Categories=Utility;
D
echo "入れました。メニューの webbing か、コマンド webbing で起動します。保存先: ~/Webbing"
