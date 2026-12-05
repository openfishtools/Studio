#!/usr/bin/env bash
# ===================================================
#   FishTools Studio - Linux Server Launcher
# ===================================================

# Resolve script directory (follow symlinks)
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"

# Target FishTools Studio (wasm) if available
WASM_DIR="$SCRIPT_DIR/../FishTools Studio (wasm)"
if [ -d "$WASM_DIR" ]; then
  cd "$WASM_DIR" || exit 1
else
  cd "$SCRIPT_DIR" || exit 1
fi

# Ensure Node and common package manager paths are available in GUI / Terminal session
export PATH="/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

# Source common profile files so nvm / fnm / volta are available when launched from .desktop
for PROFILE in "$HOME/.bashrc" "$HOME/.profile" "$HOME/.bash_profile" "$HOME/.zshrc"; do
  # shellcheck disable=SC1090
  [ -f "$PROFILE" ] && . "$PROFILE" 2>/dev/null
done

if [ -d "$HOME/.nvm" ]; then
  export NVM_DIR="$HOME/.nvm"
  [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" --no-use 2>/dev/null
fi

if [ -d "$HOME/.fnm" ]; then
  export PATH="$HOME/.fnm:$PATH"
  eval "$(fnm env 2>/dev/null)"
fi

if [ -d "$HOME/.volta" ]; then
  export VOLTA_HOME="$HOME/.volta"
  export PATH="$VOLTA_HOME/bin:$PATH"
fi

# Terminate any stale server instance on port 3000
OLD_PID=$(lsof -ti :3000 2>/dev/null)
if [ -n "$OLD_PID" ]; then
  kill -9 $OLD_PID 2>/dev/null
  sleep 0.4
fi

# Build WebAssembly binary if missing
if [ ! -f "assets/wasm/fishtools-core.wasm" ]; then
  echo "[WASM] Mengompilasi modul WebAssembly..."
  npm run build:wasm
fi

clear
echo "  OpenFishTools Studio (WASM Core Accelerated)"
echo "  Core Engine   : WebAssembly High-Performance 3D Matrix & Perspective"
echo "  Local Server  : http://localhost:3000"
echo "  Desktop Route : http://localhost:3000/desktop"
echo "  Editor Route  : http://localhost:3000/editor"
echo "==================================================="
echo ""

# Check Node.js installation
if ! command -v node >/dev/null 2>&1; then
  echo "[Error] Node.js tidak ditemukan di sistem."
  echo "Silakan install Node.js dari https://nodejs.org/ atau via package manager."
  echo "  Ubuntu/Debian : sudo apt install nodejs"
  echo "  Arch          : sudo pacman -S nodejs"
  echo "  Fedora        : sudo dnf install nodejs"
  echo ""
  read -p "Tekan Enter untuk keluar..."
  exit 1
fi

# Detect architecture for optional cloudflared binary
ARCH=$(uname -m)
if [ ! -f "cloudflared" ] && ! command -v cloudflared >/dev/null 2>&1; then
  echo "[Info] cloudflared tidak ditemukan. Mencoba download untuk Linux ($ARCH)..."
  CF_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
  if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
    CF_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64"
  elif [ "$ARCH" = "armv7l" ]; then
    CF_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm"
  fi

  if curl -fsSL -m 15 "$CF_URL" -o "cloudflared" 2>/dev/null; then
    chmod +x "cloudflared"
    echo "[OK] cloudflared berhasil didownload!"
  else
    rm -f "cloudflared"
    echo "[Info] Lewati cloudflared (server tetap berjalan di http://localhost:3000)."
  fi
  echo ""
fi

# Open default browser after server initializes in background
(
  sleep 1.5
  # Try common Linux browser launchers in order of preference
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:3000" 2>/dev/null
  elif command -v gnome-open >/dev/null 2>&1; then
    gnome-open "http://localhost:3000" 2>/dev/null
  elif command -v kde-open >/dev/null 2>&1; then
    kde-open "http://localhost:3000" 2>/dev/null
  fi
) &

# Run server
echo "[Starting] Menjalankan server..."
node server.js --tunnel || node server.js

