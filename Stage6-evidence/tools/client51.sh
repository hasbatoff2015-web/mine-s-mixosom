set -eu
for v in M F;do
 cd "${!v}"
 cp "$E/tools/client51.ts" .
 if [ "$v" = M ];then sed -i 's|^import {PvpDiagnosticsCollector}.*|const PvpDiagnosticsCollector=null|' client51.ts;fi
 node_modules/.bin/esbuild client51.ts --bundle --platform=node --format=esm --packages=external --outfile=client.mjs --define:import.meta.env='{"DEV":false}'
 VER=$v node client.mjs
done
