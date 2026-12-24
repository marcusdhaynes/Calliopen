import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Fixture, FEED, INTERVAL, fixtureManifest, verifyManifest, passive } from './fixture.mjs';
const pair=()=>crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const clean=Buffer.from(JSON.stringify({density:'compact',palette:'dark',motion:'reduced'}));
const setup=(opts={})=>{
 const {privateKey,publicKey}=pair();let time=INTERVAL;let calls=[];
 const bytes=opts.bytes||clean, manifest=fixtureManifest(bytes,1,privateKey);
 const state={checked:null,floor:0,active:{palette:'system'},pending:null,etag:null,userData:{document:'synthetic local note'}};
 const request=async(url,options)=>{calls.push([url,options]);
   if(opts.onRequest)await opts.onRequest(url);
   if(url===FEED)return {url:opts.redirect||url,status:opts.notModified?304:200,bytes:Buffer.from(JSON.stringify(opts.manifest?opts.manifest(manifest):manifest)),etag:'"fixture-1"'};
   return {url,status:200,bytes:opts.corrupt?Buffer.from('wrong'):bytes};};
 const fixture=new Fixture({state,key:publicKey,request,now:()=>time});
 return {fixture,state,calls,advance:()=>time+=INTERVAL,publicKey,manifest};
};
test('only foreground, six-hour persisted skip; signed passive activation on next boot preserves local data',async()=>{
 const {fixture:f,state:s,calls}=setup();assert.equal(await f.poll(),'idle');assert.equal(calls.length,0);
 f.open();assert.equal(await f.poll(),'staged');assert.equal(calls.length,2);assert.equal(s.active.palette,'system');
 assert.equal(await f.poll(),'throttled');assert.equal(f.boot().palette,'dark');assert.equal(s.floor,1);
 assert.deepEqual(s.userData,{document:'synthetic local note'});f.close();assert.equal(await f.poll(),'idle');
});
test('conditional 304 no object downloads, persisted restart throttle',async()=>{
 const {fixture:f,state:s,calls,advance}=setup({notModified:true});s.etag='"previous"';f.open();assert.equal(await f.poll(),'unchanged');
 assert.equal(calls.length,1);assert.equal(calls[0][1].etag,'"previous"');assert.equal(await f.poll(),'throttled');
 const restarted=new Fixture({state:s,key:f.key,request:f.request,now:f.now});restarted.open();assert.equal(await restarted.poll(),'throttled');
 advance();assert.equal(await restarted.poll(),'unchanged');assert.equal(calls.length,2);
});
test('wrong app, wrong pin, rollback floor, tampered signature and oversized object rejected',()=>{
 const {manifest:m,publicKey:k}=setup();for(const bad of [{...m,app:'iris'},{...m,sha256:'a'.repeat(64)},{...m,size:2049},{...m,keyId:'shared'}])assert.throws(()=>verifyManifest(bad,k,0));
 assert.throws(()=>verifyManifest(m,pair().publicKey,0));assert.throws(()=>verifyManifest(m,k,1));
});
test('strict passive enumerations exclude scripts, URLs, HTML, credentials and arbitrary fields',()=>{
 for(const bad of [{palette:'https://example.test',motion:'off',density:'compact'},{palette:'dark',motion:'off',density:'compact',apiKey:'synthetic'},{palette:'dark',motion:'off',density:'<script>'}])assert.throws(()=>passive(Buffer.from(JSON.stringify(bad))));
});
test('object corruption, redirected feed and signed disallowed schema reject without staging',async()=>{
 for(const opts of [{redirect:'https://example.test'},{corrupt:true},{bytes:Buffer.from('{"script":"synthetic"}')}]){const {fixture:f,state:s}=setup(opts);f.open();assert.equal(await f.poll(),'rejected');assert.equal(s.pending,null);}
});
test('close during transfer rejects pending activation, no further fetch',async()=>{
 let f;const q=setup({onRequest:async url=>{if(url===FEED)f.close();}});f=q.fixture;f.open();assert.equal(await f.poll(),'rejected');assert.equal(q.calls.length,1);assert.equal(q.state.pending,null);
});
test('failed health rolls back without touching customer document',async()=>{
 const {fixture:f,state:s}=setup();f.open();assert.equal(await f.poll(),'staged');assert.equal(f.boot(false).palette,'system');assert.equal(s.floor,0);assert.equal(s.pending,null);assert.equal(s.userData.document,'synthetic local note');
});
