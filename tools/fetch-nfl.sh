#!/usr/bin/env bash
# Downloads nflverse roster and draft data used by tools/build-nfl.ts into data/raw/nfl/.
# Source: https://github.com/nflverse/nflverse-data (CC-BY 4.0)
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)/data/raw/nfl"
mkdir -p "$DIR"
BASE=https://github.com/nflverse/nflverse-data/releases/download
LAST=${1:-$(date +%Y)}
for y in $(seq 1920 "$LAST"); do
  if curl -sSfL -o "$DIR/roster_$y.csv" "$BASE/rosters/roster_$y.csv" 2>/dev/null; then echo -n "$y "; else rm -f "$DIR/roster_$y.csv"; fi
done
echo
curl -sSfL -o "$DIR/draft_picks.csv" "$BASE/draft_picks/draft_picks.csv" && echo "downloaded draft_picks.csv"
curl -sSfL -o "$DIR/players.csv" "$BASE/players/players.csv" && echo "downloaded players.csv"
