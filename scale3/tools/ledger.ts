import {mkdtempSync,writeFileSync,readFileSync,statSync,rmSync} from "node:fs"
import {createHash} from "node:crypto"
import {JsonFileStore} from "./server/services/jsonStore"
import {EconomyService} from "./server/services/economy"
import {deepStrictEqual} from "node:assert"
const rows=[],dir=mkdtempSync('/tmp/ledger-lab-')
try {
 for(const length of [0,1000,10000,19990]) {
  const store=new JsonFileStore(dir),path=store.pathFor('economy/transactions')
  const transactions=Array.from({length},(_,i)=>({transactionId:'tx-'+(i+1),playerId:'lab'+i%300,type:'deposit',amount:1,balanceBefore:0,balanceAfter:1,reason:'BLOCK_BREAK',timestamp:1797190000000+i}))
  store.save('economy/transactions',{nextId:length+1,transactions})
  store.save('economy/balances',{players:[]})
  const e=new EconomyService(store,()=>12345),q=[],digests=[],cpu=process.cpuUsage()
  let bytes=0
  for(let i=0;i<36;i++){
   const start=performance.now()
   const result=e.deposit('lab'+i,3,'тест "🍀"\n\\',undefined,'pair-'+i)
   q.push(performance.now()-start)
   if(!result.ok)throw Error('deposit')
   bytes+=statSync(path).size
   if([0,10,35].includes(i)){
    const a=JSON.parse(readFileSync(path,'utf8'))
    const restored=new EconomyService(store)
    deepStrictEqual(restored.getTransactionHistory('lab'+i),e.getTransactionHistory('lab'+i))
    digests.push(createHash('sha256').update(JSON.stringify(a)).digest('hex'))
   }
  }
  rows.push({length,q,bytes,digests,cpu:process.cpuUsage(cpu)})
 }
 console.log(JSON.stringify(rows))
}finally{rmSync(dir,{recursive:true,force:true})}
