#!/usr/bin/env bash
# Run from repo root on an isolated Linux test machine after npm ci.
# Select disjoint physical cores (including SMT siblings) using lscpu -e.
set -euo pipefail
: "${SERVER_CPUS:?set a taskset list for all game processes}"
: "${LAB_CLIENT_CPUS:?set a separate taskset list for load generators}"
export LAB_CLIENT_CPUS
export RADIUS=${RADIUS:-4} WARM=${WARM:-15000}
out=$(mktemp -d .scale-XXXXXXXX)
echo "$out"
node_modules/.bin/esbuild scripts/scale/lab.ts --bundle --platform=node --format=esm --packages=external --outfile="$out/lab.mjs"
lscpu >"$out/host.txt"
node -v >>"$out/host.txt"
git rev-parse HEAD >>"$out/host.txt"
printf '%s\n' "server=$SERVER_CPUS client=$LAB_CLIENT_CPUS radius=$RADIUS warm=$WARM" >>"$out/host.txt"
run_world() {
  local scenario=$1 n=$2 duration=$3 mode=$4 name=$5 rc=0
  taskset -c "$SERVER_CPUS" node "$out/lab.mjs" "$scenario" "$n" "$duration" "$out/$name.json" "$mode" >"$out/$name.log" 2>&1 || rc=$?
  printf '%s %s\n' "$name" "$rc" >>"$out/status"
}
for n in ${LEVELS:-25 50 100 150 200 300}; do
  for profile in ${PROFILES:-daily explore construction pvp}; do
    run_world "$profile" "$n" "${SECONDS_PER_RUN:-120}" anarchy "$profile$n"
  done
  barrier=$(mktemp -d "$out/group-XXXXXXXX")
  for mode in anarchy survival peaceful; do
    LAB_BARRIER=$barrier run_world daily "$n" "${TRIO_SECONDS:-1800}" "$mode" "trio-$mode-$n" &
  done
  wait
done
cat "$out/status"
! grep -qv ' 0$' "$out/status"
