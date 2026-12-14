cd "$F"; git rev-parse HEAD; git status --short
for k in typecheck typecheck:server check:boundaries build check:size check:archive build:admin build:server pack:release smoke:server:prod; do
 log="$E/checks51/${k//:/-}.log"
 { git rev-parse HEAD; echo "npm run $k"; npm run "$k"; echo exit=$?; } > "$log" 2>&1
 echo "$k $(tail -1 "$log")"
done
git diff --check; git status --short
