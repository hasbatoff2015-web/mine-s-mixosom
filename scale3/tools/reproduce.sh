#!/usr/bin/env bash
# Run in a new checkout at the reported revision after npm ci.
# Usage: bash /path/to/scale3/tools/reproduce.sh
set -euo pipefail
export W=$PWD
tools=$(cd "$(dirname "$0")" && pwd)
export B=$(mktemp -d "$W/.scale-XXXXXXXX") H=$(mktemp -d "$W/.scale-XXXXXXXX")
export D=$H
mkdir -p "$B"/{ws,profiles,bench,tools} "$W/.local"
cp "$tools"/*.{py,ts} "$B/tools"
cp "$tools"/{run,levels,worlds,paired,build,bundle,direct} "$H/"
echo "$B"
for tag in origin aa final;do
 case $tag in
 origin) ref=321d1e3abd4f86559354922208630c5ee8d31d0a ;;
 aa) ref=aa5e8b8e717fd284cdbd3ebae58ff5d5717bc1a8 ;;
 final) ref=HEAD ;;
 esac
 dir="$H/$tag"
 mkdir -p "$dir/scripts/scale"
 git archive "$ref" src server shared | tar -xf - -C "$dir"
 # The historical main sends JSON. Only the lab client imports these decoders.
 for f in poseFrame sceneFrame blockFrame playerStream;do
  if ! test -f "$dir/shared/$f.ts";then cp "shared/$f.ts" "$dir/shared/";fi
 done
 cp scripts/scale/lab.ts "$dir/scripts/scale/"
 ln -s "$W/node_modules" "$dir/node_modules"
 (cd "$dir";bash "$D/bundle" "$tag";cp ".local/$tag-ws.mjs" "$W/.local/")
 bash "$H/levels" "$tag"
 if test "$tag" != origin;then
  label=before; if test "$tag" = final;then label=after;fi
  KEY=$label TIME=12 LAB_PROFILE=1 bash "$H/run" "$tag" daily:100 construction:100 pvp:100 explore:100 farm:100
 fi
done
bash "$H/worlds" 25 50 100 150 200 300
TIME=90 KEY=long WARM=5000 bash "$H/run" final daily:25 daily:300
TIME=16 KEY=radius4 RADIUS=4 bash "$H/run" final daily:25 daily:100
python3 "$B/tools/tables.py"
python3 "$B/tools/cpu.py"
