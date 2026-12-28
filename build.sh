#!/usr/bin/env bash
# Builds the custom-integration archive for the Remote (driver.json at the root, code in bin/).
set -euo pipefail
cd "$(dirname "$0")"
VERSION=$(node -p "require('./driver.json').version")
rm -rf build && mkdir -p build/bin
npm install --omit=dev --no-audit --no-fund
cp -r src/* build/bin/
cp -r icons build/bin/icons
cp -r node_modules build/bin/
find build/bin/node_modules -type d -empty -delete
cp LICENSE THIRD_PARTY.md build/bin/
cp driver.json pc-trackpad.png build/ && cp driver.json build/bin/
tar -czf "uc-intg-pc-trackpad-${VERSION}.tar.gz" -C build driver.json pc-trackpad.png bin
echo "Built uc-intg-pc-trackpad-${VERSION}.tar.gz"
