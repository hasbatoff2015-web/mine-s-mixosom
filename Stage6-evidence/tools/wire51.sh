export F=$D/sim51
cd "$F"; cp "$E/tools/compat.ts" .
node_modules/.bin/esbuild compat.ts --platform=node --format=esm --bundle --packages=external --outfile=compat.mjs
VER=7a688a87 node compat.mjs >$D/ws51.log 2>&1 || tail -9 $D/ws51.log
bash $E/tools/rollback51.sh
