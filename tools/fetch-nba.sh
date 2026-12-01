#!/usr/bin/env bash
# Downloads the Basketball-Reference CSVs used by tools/build-nba.js into data/raw/.
set -euo pipefail
cd "$(dirname "$0")/../data/raw" 2>/dev/null || { mkdir -p "$(dirname "$0")/../data/raw"; cd "$(dirname "$0")/../data/raw"; }
BASE="https://raw.githubusercontent.com/sumitrodatta/bball-reference-datasets/master/Data"
for f in "Player Totals.csv" "Advanced.csv" "All-Star Selections.csv" "Player Career Info.csv" \
         "Team Abbrev.csv" "End of Season Teams.csv" "Player Award Shares.csv"; do
  curl -sSfL -o "$f" "$BASE/${f// /%20}" && echo "downloaded $f"
done
