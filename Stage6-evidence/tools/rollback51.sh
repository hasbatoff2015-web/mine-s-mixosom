set -eu
export STORE=$(mktemp -d)
i=0
for v in "$M" "$F" "$M";do cd "$v";cp "$E/tools/rollback51.ts" .
 node_modules/.bin/esbuild rollback51.ts --bundle --platform=node --format=esm --packages=external --outfile=rollback.mjs
 node rollback.mjs $i > /tmp/a6/rb$i.log 2>&1 || { tail -12 /tmp/a6/rb$i.log;exit 1; }
 i=$((i+1))
done
cat "$E/checks51/rollback.jsonl"
