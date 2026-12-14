from tests51 import *
for v,s in [(F,'new'),(M,'old')]:
 run(v,'stream'+s,['tests/fluid-streaming.test.ts','tests/creeper-fence-plants-tooltip-ru.test.ts'],['fluid placement must not starve chunk streaming','blocks connected and corner fences'])
