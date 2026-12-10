// Offline: node scripts/test-card-badges.mjs [--expect-old] [--plugins DIR]
// Poster badges only: single-film runtime, series total, progress, unknown, and conflict handling.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2), n=args.indexOf('--plugins');
const dir=n>=0?path.resolve(args[n+1]):fileURLToPath(new URL('../plugins/',import.meta.url));
const expectOld=args.includes('--expect-old');
const ctx={signal:new AbortController().signal};
const site='https://fixture.invalid';
class PluginError extends Error{constructor(code,msg){super(msg||code);this.code=code;}}
const load=async id=>import('data:text/javascript;base64,'+await fs.readFile(path.join(dir,id+'.js')).then(b=>b.toString('base64')));
const response=(r,data,status=200)=>({url:r.url,data,headers:{'content-type':'application/json'},status,ok:status>=200&&status<300,setCookies:[]});
const env=fetch=>({PluginError,endpoint:{current:{id:'main',url:site}},log:{info(){},warn(){},debug(){}},
  codec:{utf8Decode:v=>Buffer.from(v).toString(),utf8Encode:v=>Buffer.from(v),base64Encode:v=>Buffer.from(v).toString('base64'),base64Decode:v=>Buffer.from(v,'base64'),hexEncode:v=>Buffer.from(v).toString('hex')},
  storage:{async get(){},async set(){},async delete(){},async keys(){return[]}},
  html:{parse(){throw new PluginError('FIXTURE_NO_DOM','DOM fixture not provided');}},
  http:{fetch:async r=>{assert.equal(r.signal,ctx.signal,'request must use the call signal');return fetch(r);}}});
const cases=[];
async function run(id,marker,fetch,expect,drive){
  const mod=await load(id), plugin=mod.default(env(fetch));
  const actual=await drive(plugin);
  if(expectOld){assert.notDeepEqual(actual,expect,`${id}: ${marker} must differ in the old build`);return;}
  assert.deepEqual(actual,expect,`${id}: ${marker}`);
  cases.push(id);
}
const pick=(x,keys)=>Object.fromEntries(Object.entries(keys?Object.fromEntries(keys.map(k=>[k,x[k]])):x).filter(([,v])=>v!==undefined));

// taoguo: MacCMS ajax rows carry vod_total / vod_serial / vod_duration / vod_isend.
const peach=[
  {vod_id:11,vod_name:'single',vod_total:1,vod_serial:1,vod_isend:'1',vod_remarks:'高清',vod_duration:'00:00:08'},
  {vod_id:12,vod_name:'total',vod_total:24,vod_serial:10,vod_isend:'0',vod_remarks:'更新至10集',vod_duration:'00:00:20'},
  {vod_id:13,vod_name:'progress',vod_total:0,vod_serial:7,vod_isend:'0',vod_remarks:'更新至7集'},
  {vod_id:14,vod_name:'unknown',vod_total:1,vod_serial:1,vod_isend:'0',vod_remarks:'高清',vod_duration:'00:00:00'},
  {vod_id:15,vod_name:'wide',vod_total:300,vod_serial:300,vod_isend:'1',vod_remarks:'全集',vod_duration:'01:02:05'},
  {vod_id:16,vod_name:'long',vod_total:1,vod_serial:1,vod_isend:'1',vod_remarks:'',vod_duration:'01:02:05'},
];
await run('taoguo','runtime, total, progress, unknown',r=>{
  if(new URL(r.url).pathname==='/index.php/ajax/data') return response(r,JSON.stringify({pagecount:3,list:peach}));
  throw new PluginError('NOT_FOUND','unexpected '+new URL(r.url).pathname);
},{
  badges:['00:08','共 24 集','更至 7 集','高清','共 300 集','1:02:05'],
  next:'2',types:['movie','series','series','movie','series','movie'],runtimes:[8,0,0,0,0,3725],
},async p=>{
  const page=await p.catalog.list({categoryId:''},ctx);
  return {badges:page.items.map(x=>x.badge),next:page.next,types:page.items.map(x=>x.type),runtimes:page.items.map(x=>x.durationSec||0)};
});

// Local MacCMS mirrors: vod_total is a work total; an unverified `第N集` stays as text.
await run('local.pianku','total, progress, conflict',r=>response(r,{pagecount:1,list:[
  {vod_id:1,vod_name:'a',vod_total:24,vod_serial:6,vod_remarks:'连载中'},
  {vod_id:2,vod_name:'b',vod_total:22,vod_serial:0,vod_remarks:'22集全'},
  {vod_id:3,vod_name:'c',vod_total:1,vod_serial:0,vod_remarks:'第11集'},
  {vod_id:4,vod_name:'d',vod_total:32,vod_serial:3,vod_remarks:'更新至21集'},
]}),['共 24 集','共 22 集','第11集','共 32 集'],
  async p=>(await p.catalog.list({categoryId:'37'},ctx)).items.map(x=>x.badge));

await run('local.dapian','total only when it can contain the latest episode',r=>response(r,{pagecount:1,list:[
  {vod_id:1,vod_name:'a',vod_total:195,vod_serial:0,vod_isend:0,vod_remarks:'第190集'},
  {vod_id:2,vod_name:'b',vod_total:1,vod_serial:0,vod_isend:0,vod_remarks:'第11集'},
  {vod_id:3,vod_name:'c',vod_total:0,vod_serial:0,vod_isend:0,vod_remarks:''},
]}),['共 195 集','第11集',undefined],
  async p=>(await p.catalog.list({categoryId:'2'},ctx)).items.map(x=>x.badge));

// huangguoac: the count sits inside the same <a>, never on a sibling card.
const comic=(id,note)=>`<a href="/video/${id}/" title="t${id}"><div class="hg-comic-feed-card__cover"><img data-src="https://pic.example.invalid/${id}.jpg" alt="t${id}"></div><div class="hg-comic-feed-card__copy"><div class="hg-comic-feed-card__episode">${note}</div></div></a>`;
await run('huangguoac','per-card full and progress counts',r=>{
  if(new URL(r.url).pathname==='/') return response(r,`<section class="hg-section"><h2>原创漫剧</h2><a class="hg-see-more" href="/ai-manju/">更多</a>${comic(1,'全8集')}${comic(2,'更新至6集')}${comic(3,'连载中')}</section>`);
  throw new PluginError('NOT_FOUND',new URL(r.url).pathname);
},[[{id:'1',badge:'共 8 集',totalEpisodes:8},{id:'2',badge:'更至 6 集',episodeCount:6},{id:'3'}]],
  async p=>(await p.home.getSections({},ctx)).items.map(s=>s.items.map(x=>pick(x,['id','badge','totalEpisodes','episodeCount']))));

// huangpp: the RSC card duration node carries 全 N 集 / 更新至 N 集.
const rsc=(id,note)=>`["$","div",null,{"className":"hpp-series-card","children":[["$","$L22",null,{"className":"hpp-series-card-link","href":"/series/watch/${id}/","aria-label":"t${id}"}],["$","div",null,{"className":"hpp-series-card-cover","children":[["$","$L6e",null,{"src":"https://pic.example.invalid/${id}.jpg","alt":"t${id}"}],${note?`["$","span",null,{"className":"hpp-series-card-duration","children":"${note}"}],`:''}false]}],["$","div",null,{"className":"hpp-series-card-body","children":[["$","h3",null,{"className":"hpp-series-card-title","children":"t${id}"}]]}]]}]`;
await run('huangpp','full and progress counts from the card node',r=>{
  if(new URL(r.url).pathname.startsWith('/series/all/')) return response(r,`1:${rsc(31,'全 2 集')}\n2:${rsc(32,'更新至 5 集')}\n3:${rsc(33,'')}\n`);
  throw new PluginError('NOT_FOUND',new URL(r.url).pathname);
},[{id:'31',badge:'共 2 集'},{id:'32',badge:'更至 5 集'},{id:'33'}],
  async p=>(await p.catalog.list({categoryId:'10301'},ctx)).items.map(x=>pick(x,['id','badge'])));

if(expectOld) console.log('old build loads and every badge fixture differs, as expected');
else console.log(`card badge contract: OK (${cases.length} plugins; runtime, total, progress, unknown, conflict)`);
