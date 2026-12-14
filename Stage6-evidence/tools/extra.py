from tests51 import *
for v,s in [(F,'new'),(M,'old')]:
 run(v,'release'+s,['tests/server/release-deploy.test.ts'],['accepts a git sha and rejects path segments','decodes a PNG from the installed production release'])
 run(v,'checks'+s,['tests/server/anarchy-server.test.ts','tests/server/anarchy-gameplay.test.ts','tests/player-main-integration.test.ts','tests/tnt-textures.test.mjs'],['does not forfeit an active duel','lets two clients see each other','two websocket clients get entity','keeps reach and block targeting','keeps special variants recolored'])
