#!/bin/sh
# DentFlow one-time setup for Mac / Linux. Run:  sh install.sh
cd "$(dirname "$0")" || exit 1
echo; echo " ===== DentFlow one-time setup ====="; echo

# true when "node" exists and is version 22.13 or newer (node:sqlite without a flag)
node_ok() {
  command -v node >/dev/null 2>&1 &&
    node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' >/dev/null 2>&1
}

if ! node_ok; then
  if command -v node >/dev/null 2>&1; then echo " Node.js $(node --version) is too old. DentFlow needs 22.13 or newer. Upgrading..."
  else echo " Node.js is not installed. Installing it..."; fi
  if command -v brew >/dev/null 2>&1; then
    echo " Installing Node.js 22 with Homebrew..."
    brew install node@22
    brew upgrade node@22 2>/dev/null
    brew link --force --overwrite node@22
    # node@22 is "keg-only": make sure this window uses it even if the link above was refused
    PATH="$(brew --prefix node@22)/bin:$PATH"; export PATH
    hash -r 2>/dev/null
  elif command -v apt-get >/dev/null 2>&1; then
    echo " Installing Node.js 22 with apt (asks for your password)..."
    curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs
    hash -r 2>/dev/null
  fi
  if ! node_ok; then
    echo " DentFlow needs Node.js 22.13 or newer and it could not be installed automatically."
    echo " Install the LTS version from https://nodejs.org and run this again."
    exit 1
  fi
fi
echo " Node.js version: $(node --version) (OK)"
echo " Starting DentFlow. Keep this window open while people use the system."
echo " Sign in with admin@dentflow.local / admin1234 and choose your own password."
PORT="${PORT:-8080}"; export PORT
( sleep 3; open "http://localhost:$PORT" 2>/dev/null || xdg-open "http://localhost:$PORT" >/dev/null 2>&1 ) &
exec node --disable-warning=ExperimentalWarning server.js
