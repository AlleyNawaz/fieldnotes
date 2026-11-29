// Generates an isolated browser mock. Never imported by the production app.
import { encodeFunctionData, encodeFunctionResult } from 'viem'
import { readFile } from 'node:fs/promises'
const { abi } = JSON.parse(await readFile(new URL('../artifacts/FieldNotes.json', import.meta.url), 'utf8'))
export const QA_BOARD = '0x1111111111111111111111111111111111111111'
const curator = '0x2222222222222222222222222222222222222222'
const guest = '0x3333333333333333333333333333333333333333'
const registry = '0x60b9262456de011f7d15a54cdd8c48baaa8b022f'
const encoded = (name, result) => encodeFunctionResult({ abi, functionName: name, result })
const selectors = Object.fromEntries([
  ['agentId', []], ['curator', []], ['taskCount', []], ['getTask', [0n]], ['entries', [0n, curator]], ['claim', [0n]],
].map(([name, args]) => [name, encodeFunctionData({ abi, functionName: name, args }).slice(0, 10)]))
const results = {
  agentId: encoded('agentId', registry), curator: encoded('curator', curator),
  task: encoded('getTask', { title: 'Local fixture task', instructions: 'LOCAL MOCK ONLY. Check a public entrance and write a report.', open: true }),
  entries: encoded('entries', [0, `0x${'0'.repeat(64)}`, 0n]),
}
export function fixtureScript() {
  return `(()=>{
const qa = window.__fieldnotesQA = { curator:'${curator}',guest:'${guest}',accounts:[],count:0,chain:'0x38',reject:false,balance:1,registryError:false,rpcError:false };
const events = new Map();qa.emit=(event,args)=>events.get(event)?.forEach(fn=>fn(args));
const provider={on:(event,fn)=>events.set(event,[...(events.get(event)||[]),fn]),request:async({method})=>{
 if(method==='eth_requestAccounts'){if(qa.reject)throw Object.assign(new Error('User rejected'),{code:4001});qa.accounts=[qa.curator];return qa.accounts}
 if(method==='eth_accounts')return qa.accounts;
 if(method==='eth_chainId')return qa.chain;
 if(method==='wallet_switchEthereumChain'){qa.chain='0x38';qa.emit('chainChanged','0x38');return null}
 if(method==='eth_sendTransaction')throw Object.assign(new Error('User rejected local transaction'),{code:4001});
 throw new Error('Unimplemented local provider method '+method)
}};Object.defineProperty(window,'ethereum',{value:provider,configurable:true});
const selectors=${JSON.stringify(selectors)},results=${JSON.stringify(results)};
window.fetch=async(url,options)=>{if(qa.rpcError)throw new TypeError('Local mock RPC unavailable');
 const payload=JSON.parse(options.body);const respond=request=>{let result='0x';let error;
 if(request.method==='eth_chainId')result='0x38';
 else if(request.method==='eth_blockNumber')result='0x1';
 else if(request.method==='eth_call'){
 const call=request.params[0];const selector=(call.data||'').slice(0,10);
 if(call.to?.toLowerCase()==='${registry}') {if(qa.registryError)error={code:-32000,message:'Local registry lookup unavailable'};else result='0x'+BigInt(qa.balance).toString(16).padStart(64,'0')}
 else if(selector===selectors.agentId)result=results.agentId;
 else if(selector===selectors.curator)result=results.curator;
 else if(selector===selectors.taskCount)result='0x'+BigInt(qa.count).toString(16).padStart(64,'0');
 else if(selector===selectors.getTask)result=results.task;
 else if(selector===selectors.entries)result=results.entries;
 else if(selector===selectors.claim)result='0x';
 else error={code:-32601,message:'Unimplemented local call'};
 } else error={code:-32601,message:'Unimplemented local RPC '+request.method};
 return {jsonrpc:'2.0',id:request.id,...(error?{error}:{result})}};
 return new Response(JSON.stringify(Array.isArray(payload)?payload.map(respond):respond(payload)),{headers:{'Content-Type':'application/json'}})
};
})();
`
}
