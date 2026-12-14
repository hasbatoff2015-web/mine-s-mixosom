from pathlib import Path
import collections,json,csv
root=Path(__file__).parent.parent
buckets={
 'GC':'(garbage collector)',
 'writev':'writev writevGeneric Socket._writev',
 'storage':'persistTransactions persistBalances persistPlaced save saveNether load storeSnapshot serializeModifications readFileSync writeFileSync renameSync flushWorldSnapshot',
 'light':'processChunkLighting continueWork fillColumn seedSkyColumn seedBlockColumn floodNode relightRegion finishWork changedBorders skyLightAtIndex ensureChunkLighting ensureSky',
 'generation':'fillTerrainColumn caveDepositVoxels advanceGenerate finishGeneratedChunk isCave caveColumnAt generate fbm2D activateGeneratedFluidBoundaries',
 'pose':'replicatePlayers poseDelta frameHeader frameJson publicPose makeView publicView deltaRow frameTiming',
 'collision':'findLadderContact overlapsBlock moveAxis blockCollisionBoxes intersectsBlockType updateHorizontalVelocity movementMultiplier tickMovement',
 'combat':'resolveSequencedAttack handleSequencedAttack recordCombatPoses attack recordActionPose',
 'stream':'streamColumns syncChunksFor ensureChunk',
 'send':'sendFrame sendEncoded sendText encodeMessage sendBlockRow flushBlocks sendTo send flushTickNetwork',
 'input':'parseClientMessage decodeJson commandFromInput inputFromCommand',
 'players':'tickConnectedPlayers tickPlayers',
 'world':'simulateGameplayTick takeDueFluids updateRedstone tickGameplayKernel',
}
sets={k:({v} if k=='GC' else set(v.split())) for k,v in buckets.items()}
rows=[]; top=[]
for path in sorted(root.glob('profiles/*.cpuprofile')):
 p=json.load(open(path));nodes={n['id']:n for n in p['nodes']};parent={i:n['id']for n in nodes.values()for i in n.get('children',[])}
 c=collections.Counter();selfs=collections.Counter()
 for i,n in nodes.items():
  if not n['hitCount']:continue
  pathnames=[n['callFrame']['functionName']]
  while i in parent:
   i=parent[i];pathnames.append(nodes[i]['callFrame']['functionName'])
  name=pathnames[0];selfs[name]+=n['hitCount']
  calls=set(pathnames)
  key='idle' if name=='(idle)' else next((k for k,s in sets.items() if calls & s),'other')
  c[key]+=n['hitCount']
 active=sum(c.values())-c['idle']
 rows.append({'run':path.stem,'active':active,'idle':c['idle'],**{k:round(c[k]*100/active,3)for k in [*sets,'other']}})
 top.extend(dict(run=path.stem,method=k,samples=v)for k,v in selfs.most_common(100))
for name,data in [('cpu',rows),('self',top)]:
 with open(root/(name+'.csv'),'w')as f:
  w=csv.DictWriter(f,fieldnames=data[0].keys());w.writeheader();w.writerows(data)
