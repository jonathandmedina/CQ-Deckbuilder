#!/usr/bin/env bash
# Dec 2: runs every Node test and AI simulation in this folder, the same way on a laptop and on GitHub.
# Each file is a standalone script that exits 0 when it passes. A failing file prints its last lines; the run goes on
# to the end and then exits 1 if anything failed.
# Run from anywhere: bash tests/run-all.sh
# Not run here: the other browser checks (tests/*_test.py), which need Python and Playwright. tests/arena_layout_test.py and
# tests/offline_test.py run when python3 has Playwright and are skipped otherwise.
cd "$(dirname "$0")/.." || exit 1
pass=0; fail=0; failed=""
out="$(mktemp)"; trap 'rm -f "$out"' EXIT
for f in tests/*.test.js tests/ai_games_parity.js tests/set2_ai_games.js tests/set2_necro_ai_games.js tests/set3_dk_ai_games.js tests/u68_trap_ai_games.js tests/trials_ai.js; do
  if node "$f" >"$out" 2>&1; then
    pass=$((pass+1)); echo "ok    $f  $(tail -n 1 "$out" | cut -c1-110)"
  else
    fail=$((fail+1)); failed="$failed $f"; echo "FAIL  $f"; tail -n 25 "$out" | sed 's/^/      /'
    [ -n "$GITHUB_ACTIONS" ] && echo "::error file=$f::$f failed"
  fi
done
# Dec 18: the Arena board layout browser check runs too, where Python has Playwright (skipped, not failed, where it doesn't)
# Dec 19: so does the offline play check
for f in tests/arena_layout_test.py tests/offline_test.py; do
if python3 -c "import playwright" >/dev/null 2>&1; then
  if python3 "$f" >"$out" 2>&1; then pass=$((pass+1)); echo "ok    $f  $(tail -n 1 "$out" | cut -c1-110)"
  else fail=$((fail+1)); failed="$failed $f"; echo "FAIL  $f"; tail -n 25 "$out" | sed 's/^/      /'; [ -n "$GITHUB_ACTIONS" ] && echo "::error file=$f::$f failed"; fi
else echo "skip  $f  (needs Python with Playwright: pip install playwright; playwright install chromium)"; fi
done
echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ] || { echo "failed:$failed"; exit 1; }
