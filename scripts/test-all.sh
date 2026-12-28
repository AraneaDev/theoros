#!/usr/bin/env bash
# Run all test suites and report a summary at the end.
# Each suite runs regardless of whether previous suites failed.

set -o pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
BOLD='\033[1m'
RESET='\033[0m'

results=()
exit_code=0

run_suite() {
  local name="$1"
  local dir="$2"
  echo ""
  echo -e "${BOLD}━━━ Running $name tests ━━━${RESET}"
  echo ""
  (cd "$dir" && npm test)
  local code=$?
  if [ $code -eq 0 ]; then
    results+=("${GREEN}✓${RESET} $name")
  else
    results+=("${RED}✗${RESET} $name")
    exit_code=1
  fi
}

run_suite "Server"    "server"
run_suite "Dashboard" "dashboard"
run_suite "SDK"       "sdk/browser"
run_suite "SDK Node"  "sdk/node"

echo ""
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
echo -e "${BOLD}  Test Summary${RESET}"
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"
for r in "${results[@]}"; do
  echo -e "  $r"
done
echo -e "${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}"

if [ $exit_code -eq 0 ]; then
  echo -e "  ${GREEN}${BOLD}All suites passed${RESET}"
else
  echo -e "  ${RED}${BOLD}Some suites failed${RESET}"
fi
echo ""

exit $exit_code
