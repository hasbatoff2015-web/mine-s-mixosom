set -eu
for v in M F;do
 cd "${!v}";cp "$E/tools/close51.ts" .
 node_modules/.bin/esbuild close51.ts --platform=node --format=esm --packages=external --bundle --target=node20 --outfile=close.mjs
done
for n in ${COUNTS:-2 10 20 25 50 100}; do
 for v in ${ORDER:-M F};do
  cd "${!v}"; VER=$v node close.mjs "$n" >"/tmp/a6/${TAG:-load}$v$n.log" 2>&1 || { tail -15 "/tmp/a6/${TAG:-load}$v$n.log"; exit 1; }
 done
done
