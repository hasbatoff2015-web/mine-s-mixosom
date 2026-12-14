set -eu
while ! test -s "$D/strict.json"; do sleep 3; done
cd "$F"; node_modules/.bin/vitest run tests/server/pending-melee-lifecycle.test.ts -t 'rejects all attacker gamemode transitions' --maxWorkers=1 --minWorkers=1 --reporter=default --reporter=json --outputFile.json="$D/solo.json" >$D/solo.log 2>&1 || tail -9 $D/solo.log
python3 "$E/tools/strict_retry.py"
cd "$E"
export F=$D/sim51
TAG=solo51 COUNTS='2 25 50' SAMPLES=100 PACE=1 ORDER='M F' taskset -c 2 bash tools/close51.sh
