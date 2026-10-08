#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1 || ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' >/dev/null 2>&1; then
  echo "DentFlow needs Node.js 22.13 or newer. Run  sh install.sh  or install the LTS version from https://nodejs.org first."; exit 1
fi
echo "Running DentFlow with sample data in a separate 'data-demo' folder (your real data is untouched)."
echo "The demo uses port 8090, so it can run next to your real DentFlow (port 8080)."
echo "Open http://127.0.0.1:8090 and sign in as ceo@dentflow.local / demo1234"
DATA_DIR=data-demo; PORT=8090; HOST=127.0.0.1; export DATA_DIR PORT HOST
exec node --disable-warning=ExperimentalWarning server.js --demo
