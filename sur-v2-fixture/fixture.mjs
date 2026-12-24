// Synthetic-only Calliopen passive preferences experiment. Not wired to a native shell.
import crypto from 'node:crypto';
export const ORIGIN='https://marcusdhaynes.github.io';
export const FEED=ORIGIN+'/Calliopen/sur-v2/stable.json';
export const KEY='calliopen-sur-fixture-v2';
export const INTERVAL=21600000;
const MAX=2*1024, MAX_MANIFEST=8192;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===keys.sort().join(',');
const canonical=o=>JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:a>b?1:0)));
const check=(b)=>{if(!b)throw Error('rejected')};
export function fixtureManifest(bytes,build,key){
 const m={app:'calliopen',channel:'fixture',keyId:KEY,build,size:bytes.length,sha256:hash(bytes)};
 return {...m,signature:crypto.sign('sha256',Buffer.from(canonical(m)),key).toString('base64')};
}
export function verifyManifest(m,key,floor){
 check(exact(m,['app','channel','keyId','build','size','sha256','signature']));
 check(m.app==='calliopen'&&m.channel==='fixture'&&m.keyId===KEY&&Number.isSafeInteger(m.build)&&m.build>floor);
 check(Number.isSafeInteger(m.size)&&m.size>0&&m.size<=MAX&&/^[a-f0-9]{64}$/.test(m.sha256));
 check(key.asymmetricKeyType==='ec'&&key.asymmetricKeyDetails.namedCurve==='prime256v1');
 check(typeof m.signature==='string'&&/^[A-Za-z0-9+/]{10,100}={0,2}$/.test(m.signature));
 const {signature,...body}=m;
 check(crypto.verify('sha256',Buffer.from(canonical(body)),key,Buffer.from(signature,'base64')));
 return m;
}
export function passive(bytes){
 check(bytes.length<=MAX);
 const o=JSON.parse(bytes.toString('utf8'));
 check(exact(o,['density','palette','motion']));
 check(['compact','comfortable'].includes(o.density));
 check(['system','dark','light'].includes(o.palette));
 check(['off','reduced','normal'].includes(o.motion));
 return Object.freeze(o);
}
export class Fixture {
 constructor({state,key,request,now}){Object.assign(this,{state,key,request,now});this.generation=0;this.visible=false;}
 open(){this.visible=true;this.generation++;}
 close(){this.visible=false;this.generation++;}
 async poll(){
  if(!this.visible||this.running)return 'idle';
  if(this.state.checked!==null&&this.now()-this.state.checked<INTERVAL)return 'throttled';
  const g=this.generation; const alive=()=>check(this.visible&&g===this.generation);
  this.running=true;this.state.checked=this.now();
  try{
   const res=await this.request(FEED,{etag:this.state.etag,redirect:'error',max:MAX_MANIFEST});alive();
   check(res.url===FEED);
   if(res.status===304)return 'unchanged';
   check(res.status===200&&res.bytes.length<=MAX_MANIFEST);
   const m=verifyManifest(JSON.parse(res.bytes.toString()),this.key,this.state.floor);
   const url=ORIGIN+'/Calliopen/sur-v2/objects/'+m.sha256;
   const obj=await this.request(url,{redirect:'error',max:MAX});alive();
   check(obj.url===url&&obj.status===200&&obj.bytes.length===m.size&&hash(obj.bytes)===m.sha256);
   const value=passive(obj.bytes);alive();
   // Fixture transaction only; production needs atomic filesystem persistence and revalidation at boot.
   this.state.pending={build:m.build,value};
   this.state.etag=typeof res.etag==='string'&&/^"[A-Za-z0-9-]{1,80}"$/.test(res.etag)?res.etag:null;
   return 'staged';
  }catch{return 'rejected'}finally{this.running=false}
 }
 boot(healthy=true){
  if(!this.state.pending)return this.state.active;
  const candidate=this.state.pending;this.state.pending=null;
  if(!healthy){this.state.etag=null;return this.state.active;}
  this.state.active=candidate.value;this.state.floor=candidate.build;return this.state.active;
 }
}
