#!/bin/sh
# Pixel audit of every screen, one Electron process per screen so nothing carries over. Needs the test server on 7790.
#   STATES="chat settings" sh runall.sh   runs only those screens (names: see states.cjs).
# AU_STRICT=1 reports any one-row difference; set AU_ALL=1 instead to list every measured box.
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../.."
for st in ${STATES:-home chat panel-tasks panel-artifacts panel-agents panel-terms panel-files panel-browser studio-1 studio-2 studio-3 studio-4 model-menu perm-pop mode-pop ws-pop ctx-menu slash settings settings-tab2 settings-tab3 settings-tab4 keys keys-edited customizations memory automations models transfer tooltip winctl env-modal cust-mcp vision-card vision-chip image-editor compact-meter sandbox-card chess-card chess-review block-cascade-btn block-cascade block-cascade-paused secret-card}; do
  AU_STRICT=1 AU_ONLY=$st timeout 120 ./node_modules/.bin/electron "$HERE/eaudit.cjs" "$HERE/states.cjs" 2>&1 | grep -v "ERROR:\|^$"
done
