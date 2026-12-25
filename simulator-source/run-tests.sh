#!/bin/sh
# All tests: engine against version 1, then the app itself (two starts). Needs a display; on a server use xvfb-run.
cd "$(dirname "$0")" && node test/regression.mjs | tail -1 && node test/sensitivity.mjs | tail -1 || exit 1
X=""; [ -z "$DISPLAY" ] && X="xvfb-run -a -s '-screen 0 1920x1200x24'"
for p in 1 2; do eval "HB_TEST_PHASE=$p $X ./node_modules/.bin/electron --no-sandbox test/harness.js" 2>&1 | grep "\[test\]" | grep -v PASS; done
