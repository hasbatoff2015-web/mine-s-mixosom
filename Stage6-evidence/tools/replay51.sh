cd "$D/sim51"
for key in abF new91 new41; do
 cp "$E/tools/$key.ts" .
 node_modules/.bin/vite-node "$key.ts" > "$D/$key.log" 2>&1 || head -12 "$D/$key.log"
done
