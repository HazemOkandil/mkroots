#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Run  sh install.sh  or install the LTS version from https://nodejs.org, then run this again."; exit 1
fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' >/dev/null 2>&1; then
  echo "This computer has Node.js $(node --version), which is too old. DentFlow needs 22.13 or newer."
  echo "Run  sh install.sh  or install the LTS version from https://nodejs.org, then run this again."; exit 1
fi
# never create a new, empty database here; a brand-new installation is started once by install.sh
export REQUIRE_EXISTING_DB=1
echo "Starting DentFlow... keep this window open while people use the system."
exec node --disable-warning=ExperimentalWarning server.js
