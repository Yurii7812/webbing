#!/bin/sh
# webbing を 1 行で入れる・最新にする(Linux・Mac):
#   curl -fsSL https://raw.githubusercontent.com/Yurii7812/webbing/main/install/bootstrap.sh | sh
# 作業フォルダ(~/.local/share/webbing)に取ってきて組み立て、「webbing」コマンドと(Linuxは)メニューを作る。
# もう一度同じ 1 行を実行すると最新になる。必要なもの: git と Node.js(npm)。
set -eu
for c in git node npm; do
  command -v "$c" >/dev/null 2>&1 || { echo "$c が必要です。先に入れてください(Debian・Ubuntu: sudo apt install git nodejs npm)" >&2; exit 1; }
done
DIR="${WEBBING_DIR:-$HOME/.local/share/webbing}"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only
else
  mkdir -p "$(dirname "$DIR")"
  git clone --depth 1 https://github.com/Yurii7812/webbing.git "$DIR"
fi
(cd "$DIR" && npm install --no-audit --no-fund && { [ -x node_modules/electron/dist/electron ] || node node_modules/electron/install.js; } && node build.mjs)
mkdir -p "$HOME/.local/bin"
cat > "$HOME/.local/bin/webbing" <<LAUNCH
#!/bin/sh
# 使い方: webbing / webbing --update(最新にする)
if [ "\${1:-}" = "--update" ]; then
  curl -fsSL https://raw.githubusercontent.com/Yurii7812/webbing/main/install/bootstrap.sh | sh; exit \$?
fi
[ -x "$DIR/node_modules/electron/dist/electron" ] || { echo "Electron が未取得です。取り直します…"; (cd "$DIR" && node node_modules/electron/install.js) || exit 1; }
exec "$DIR/node_modules/electron/dist/electron" "$DIR" "\$@"
LAUNCH
chmod +x "$HOME/.local/bin/webbing"
if [ "$(uname -s)" = "Linux" ]; then
  mkdir -p "$HOME/.local/share/applications" "$HOME/.local/share/icons/hicolor/512x512/apps"
  cp "$DIR/assets/icon.png" "$HOME/.local/share/icons/hicolor/512x512/apps/webbing.png"
  cat > "$HOME/.local/share/applications/webbing.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=webbing
Comment=網目状に考えをつなぐボード
Exec="$HOME/.local/bin/webbing" %U
Icon=webbing
Terminal=false
Categories=Office;Utility;
StartupWMClass=webbing
DESKTOP
fi
echo "入れました。「webbing」で起動できます(メニューにも出ます)。"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo "(いまのターミナルで webbing が見つからない場合は、ログインし直すか $HOME/.local/bin を PATH に足してください)";; esac
