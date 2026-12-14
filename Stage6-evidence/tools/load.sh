set -eu
for v in M F;do
 cd "${!v}";cp "$E/tools/load.ts" .
 node_modules/.bin/esbuild load.ts --platform=node --format=esm --packages=external --bundle --target=node20 --outfile=load.mjs
done
for n in ${COUNTS:-2 10 20 50 100}; do
 for v in ${ORDER:-M F};do
  cd "${!v}"; VER=$v node load.mjs "$n" >"/tmp/a6/${TAG:-load}$v$n.log" 2>&1 || { tail -15 "/tmp/a6/${TAG:-load}$v$n.log"; exit 1; }
 done
done
