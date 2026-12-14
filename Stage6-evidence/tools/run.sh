set -e
for i in old91 final91 old41 final41 stage2; do
 case "$i" in old*) cd "$M";; final*) cd "$F";; stage2) cd /tmp/a6/65dc2c39;; esac
 cp "$E/tools/$i.ts" .
 node_modules/.bin/vite-node "$i.ts" >"/tmp/a6/$i.log" 2>&1
done
