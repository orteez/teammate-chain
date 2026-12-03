#!/usr/bin/env bash
# Downloads the Lahman Baseball Database CSVs (SABR, 1871-2025 release) used by tools/build-mlb.ts into data/raw/mlb/.
# SABR publishes them in a shared Box folder: https://sabr.org/lahman-database/
# If a download fails after a new release, update the file ids below from that folder.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)/data/raw/mlb"
mkdir -p "$DIR"
SHARE=y1prhc795jk8zvmelfd3jq7tl389y6cd
declare -A FILES=(
  [People.csv]=2084263017537
  [Appearances.csv]=2084267195632
  [Teams.csv]=2084266946255
  [AllstarFull.csv]=2084259592081
  [AwardsPlayers.csv]=2084273346810
  [AwardsSharePlayers.csv]=2084271782061
  [HallOfFame.csv]=2084268925644
  [Batting.csv]=2084272468053
  [Pitching.csv]=2084261668691
)
for f in "${!FILES[@]}"; do
  curl -sSfL -o "$DIR/$f" "https://sabr.box.com/index.php?rm=box_download_shared_file&shared_name=$SHARE&file_id=f_${FILES[$f]}"
  head -c 200 "$DIR/$f" | grep -q ',' || { echo "unexpected content in $f" >&2; exit 1; }
  echo "downloaded $f"
done
