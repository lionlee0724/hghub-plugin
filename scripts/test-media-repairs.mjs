// Offline HPP regression fixtures. Usage: node scripts/test-media-repairs.mjs [--expect-old] [--plugins DIR]
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2), n=args.indexOf('--plugins');
const dir=n>=0?path.resolve(args[n+1]):fileURLToPath(new URL('../plugins/',import.meta.url));
const expectOld=args.includes('--expect-old');
const ctx={signal:new AbortController().signal};
const src='https://fixture.invalid', hls=src+'/series/1.m3u8?x=1%2F2&y=3';
class PluginError extends Error{constructor(code,msg){super(msg||code);this.code=code;}}
function node({attrs={},children={},text='',html='',tag='div'}={}){
 const childrenFor=s=>children[s]||[];
 return {tag,attr:k=>attrs[k]??null,attrs:()=>({...attrs}),select:childrenFor,first:s=>childrenFor(s)[0]||null,text:()=>text,ownText:()=>text,html:()=>html};
}
const link=(href,text)=>node({attrs:{href},text,tag:'a'});
const checked=(actual,expected,marker)=>assert.deepEqual(actual,expected,marker);
const suites=[];
const suite=(id,marker,fn)=>suites.push({id,marker,fn});
const hg=(fetch,doc=()=>node(),settings={})=>{
 return {endpoint:{current:{id:'main',url:src}},PluginError,settings:{get:k=>settings[k]},log:{warn(){}},
  html:{parse:doc},codec:{utf8Decode:v=>Buffer.from(v).toString('utf8'),base64Decode:v=>Buffer.from(v,'base64')},
  http:{fetch:async r=>{assert.equal(r.signal,ctx.signal,'request must use call signal');return fetch(r);}}};
};
const response=(r,data,headers={},status=200)=>({url:r.url,data,headers,status,ok:status>=200&&status<300,setCookies:[]});

for(const id of ['taoguo','meiguo','miguo','ningguo'])suite(id,'fruit unique owned episodes',async mod=>{
 const calls=[];
 const p1='/index.php/vod/play/id/101/sid/3/nid/1.html',v2='/vodplay/101-3-2.html';
 const anchors=[link(p1,'立即播放'),link('/vodplay/101-3-1.html','第1集'),link(v2,'第2集'),
  link('/vodplay/202-3-1.html','其他作品'),link('https://other.invalid/vodplay/101-3-9.html','其他站点'),
  link('/?next=/vodplay/101-3-7.html','普通链接'),link('https://fixture.invalid/vodplay/101-4-1.html','正片')];
 const doc=node({children:{'a':anchors,'a[href]':anchors,'h1':[node({text:'Fixture Show'})]}});
 const plugin=mod.default(hg(r=>{calls.push(new URL(r.url).pathname);return response(r,r.url.includes('/detail/')||r.url.includes('/voddetail/')?'detail':'player_aaaa='+JSON.stringify({url:hls,encrypt:0})+'</script>');},()=>doc));
 const d=await plugin.media.getDetail({id:'101'},ctx);
 checked(d.playlists.map(p=>[p.id,p.episodes.map(e=>e.id)]),[['3',['p:101-3-1','v:101-3-2']],['4',['v:101-4-1']]],'fruit unique owned episodes');
 checked(d.playlists[0].episodes.map(e=>[e.index,e.episodeNumber,e.label]),[[1,1,'第1集'],[2,2,'第2集']],'fruit numbering and label');
 for(const [episodeId,suffix] of [['p:101-3-1',p1],['v:101-3-1','/vodplay/101-3-1.html'],['v:101-3-2',v2]]){
  const v=await plugin.media.resolvePlayback({mediaId:'101',playlistId:'3',episodeId,reason:'play'},ctx);
  assert.equal(v.streams[0].url,hls);assert.equal(calls.at(-1),suffix);
 }
 const before=calls.length;
 for(const [mediaId,playlistId,episodeId] of [['202','3','p:101-3-1'],['101','4','p:101-3-1'],['101','3','bad']]){
  await assert.rejects(()=>plugin.media.resolvePlayback({mediaId,playlistId,episodeId},ctx),e=>e.code==='INVALID_ARGUMENT');
 }
 assert.equal(calls.length,before,'invalid selections must not perform I/O');
 if(id==='miguo'){
  const many=Array.from({length:21},(_,i)=>link('/vodplay/101-'+(i+1)+'-1.html','第1集'));
  const nodes=node({children:{'a':many,'a[href]':many,h1:[node({text:'Fixture Show'})]}}),settings={playlistGroup:1};
  const ext=mod.default(hg(r=>response(r,'detail'),()=>nodes,settings));
  const lines=async()=>(await ext.media.getDetail({id:'101'},ctx)).playlists;
  const firstGroup=await lines();assert.equal(firstGroup.length,20);settings.playlistGroup=2;
  const lastGroup=await lines();checked(lastGroup.map(x=>[x.id,x.label,x.episodes[0].id]),[['21','线路 21','v:101-21-1']]);
  assert.equal(new Set([...firstGroup,...lastGroup].map(x=>x.id)).size,21);
  settings.playlistGroup=99;assert.equal((await lines())[0].id,'1');
 }
});

suite('youguo','full catalog cards',async mod=>{
 const calls=[];
 const plugin=mod.default(hg(r=>{
  calls.push(r.query);const page=Number(r.query.pg||1),full=r.query.ac==='detail';
  const base={vod_id:page*10,vod_name:'Fixture A'}, other={vod_id:page*10+1,vod_name:'Fixture B'};
  return response(r,{code:1,pagecount:2,list:full?[{...base,vod_pic:'/a.jpg?x=1%2F2'},{...other,vod_pic_thumb:'//images.invalid/b.png'}]:[base,other]});
 }));
 for(const [fn,params] of [[plugin.catalog.list,{categoryId:'9'}],[plugin.home.listSection,{sectionId:'cat:9'}],[plugin.search.search,{query:'fixture'}]]){
  const first=await fn(params,ctx);checked(first.items.map(x=>x.cover),[src+'/a.jpg?x=1%2F2','https://images.invalid/b.png'],'full catalog cards');
  assert.equal(first.next,'2');checked(first.items.map(x=>x.id),['10','11']);const next=await fn({...params,cursor:first.next},ctx);
  checked(next.items.map(x=>x.id),['20','21']);assert.equal(next.next,null);assert.equal(calls.at(-1).pg,'2');
 }
 assert.equal(calls.length,6,'one request per page, no per-card requests');
 checked(calls.map(x=>x.t||x.wd),['9','9','9','9','fixture','fixture']);
});

suite('porny','background poster extraction',async mod=>{
 const part=(suffix,im,style)=>{
  const box=style?node({attrs:{style}}):null;
  const a=node({attrs:{href:'/video/view/'+suffix},children:{img:im?[node({attrs:im})]:[],'.img[style]':box?[box]:[]}});
  return node({children:{'a.display':[a],'a.title':[node({text:'Fixture '+suffix})],img:a.select('img')}});
 };
 const cards=[part('AAAAAAAA',null,'background-image: url("//cdn.invalid/a.jpg?q=1%2F2&v=1")'),
  part('BBBBBBBB',{'data-src':'/img/b.jpg'},'background: url(//cdn.invalid/not-b.jpg)'),
  part('CCCCCCCC',{src:'data:image/gif;base64,AAAA'},"background-image:url('/img/c.png')"),
  part('DDDDDDDD',null,"background-image:url('javascript:void(0)')")];
 const plugin=mod.default(hg(r=>response(r,'card list'),()=>node({children:{'div.video-elem':cards}})));
 const category=(await plugin.catalog.getCategories({},ctx))[0].id;
 for(const result of [await plugin.catalog.list({categoryId:category},ctx),await plugin.search.search({query:'fixture'},ctx)]){
  checked(result.items.map(x=>x.cover),['https://cdn.invalid/a.jpg?q=1%2F2&v=1','https://91porny.com/img/b.jpg','https://91porny.com/img/c.png',undefined],'background poster extraction');
 }
});

suite('cg91.source','quoted banner poster extraction',async mod=>{
 const script1='loadBannerDirect('+JSON.stringify('https://cdn.invalid/art.jpg?x=1%2F2&y=3').replaceAll('/','\\/')+', "x", document.querySelector("any"));';
 const script2="loadBannerDirect('http://cdn.invalid/legacy.png', 'x');";
 const scripts=[script1,script2,'loadBannerDirect(getUrl(), 1);','loadBannerDirect("https://cdn.invalid/ad.html", 1);'];
 const cards=scripts.map((s,i)=>node({attrs:{id:'post-card-'+(100+i)},html:'<script>'+s+'</script>',children:{'h2.post-card-title':[node({text:'Fixture'})],script:[node({html:s})]}}));
 const plugin=mod.default(hg(r=>response(r,'<html>fixtures</html>'),()=>node({children:{a:[link('/','home')],'div.post-card':cards}})));
 const list=await plugin.catalog.list({categoryId:'14'},ctx), result=list.items;
 checked(result.map(x=>x.cover?.url),['https://cdn.invalid/art.jpg?x=1%2F2&y=3','https://cdn.invalid/legacy.png',undefined,undefined],'quoted banner poster extraction');
 for(const c of result.slice(0,2)){assert.equal(c.cover.transform.type,'aes-cbc');assert.equal(c.cover.transform.padding,'pkcs7');}
 const home=await plugin.home.getSections({},ctx);checked(home.items[0].items.map(x=>x.id),result.map(x=>x.id));
 assert.equal(home.items[0].items[0].cover,undefined,'untested feeds retain the original cover behavior');
 assert.equal(home.items[0].items[1].cover.url,'https://cdn.invalid/legacy.png');
});

suite('local.kanmovie','default direct playlist',async mod=>{
 const id='unit~23',direct='https://m.invalid/e1.m3u8?sig=s%2Fw',mp4='https://m.invalid/e2.mp4';
 const page1='https://web.invalid/1.html',page2='https://web.invalid/2.html';
 const video={apiId:id,name:'Fixture',playFrom:'web$$$mixed$$$direct',playUrl:[
   '第1集$'+page1+'#第2集$'+page2,'第1集$'+mp4+'#第2集$'+page2,'第1集$'+direct+'#第2集$'+mp4
 ].join('$$$')};
 let fallback=false;const plugin=mod.default(hg(r=>{
  const u=new URL(r.url);let obj;
  if(u.pathname==='/api/detail-snapshot'){if(fallback)return response(r,'{}',{},404);obj={video};}
  else if(u.pathname==='/admin-api/sources')obj={sources:[{key:'unit',api:'https://fixture.invalid/data'}]};
  else if(u.pathname==='/data')obj={list:[{vod_id:23,vod_name:'Fixture',vod_play_from:video.playFrom,vod_play_url:video.playUrl}]};
  else throw Error('unexpected fixture route');
  return response(r,JSON.stringify(obj));
 }));
 for(const state of [false,true]){
  fallback=state;const d=await plugin.media.getDetail({id},ctx);
  checked(d.playlists.map(x=>x.id),['direct','mixed','web'],'default direct playlist');
  checked(d.playlists[0].episodes.map(x=>[x.id,x.index]),[['第1集',1],['第2集',2]]);
  let y=await plugin.media.resolvePlayback({mediaId:id,episodeId:'第1集'},ctx);assert.equal(y.streams[0].url,direct);
  y=await plugin.media.resolvePlayback({mediaId:id,playlistId:'web',episodeId:'第2集'},ctx);assert.equal(y.streams[0].kind,'page');assert.equal(y.streams[0].url,page2);
  assert(!('url' in d.playlists[0].episodes[0]));
 }
});

suite('local.pianku','HTML is not a progressive stream',async mod=>{
 const settings={pageAction:'resolver'};let target='https://www.iqiyi.com/x.html?back=foo.mp4',mime='text/html',enc=0,probes=0,requests=0;
 const plugin=mod.default(hg(r=>{
  requests++;
  if(r.method==='HEAD'){probes++;return response(r,'',{'content-type':mime});}
  return response(r,'fixture');
 },()=>node({children:{'[data-player], .mac_player, .player-wrap':[node({html:'player_aaaa='+JSON.stringify({url:target,encrypt:enc})+';</script>'})]}}),settings));
 const play=async()=> (await plugin.media.resolvePlayback({mediaId:'12',playlistId:'1',episodeId:'12-1-2',reason:'play'},ctx)).streams[0];
 checked((await play()).kind,'page','HTML is not a progressive stream');assert.equal(probes,0);
 settings.pageAction='external';assert.equal((await play()).kind,'external');settings.pageAction='resolver';
 target='https://files.invalid/v?id=1';assert.equal((await play()).kind,'page');assert.equal(probes,1);
 mime='video/mp4; charset=binary';assert.equal((await play()).format,'progressive');
 mime='application/vnd.apple.mpegurl';assert.equal((await play()).format,'hls');
 target=encodeURIComponent(hls);enc=1;const signed=await play();assert.equal(signed.url,hls);assert.equal(signed.format,'hls');
 target='https://files.invalid/v.mp4?x=1%2F2';enc=1;assert.equal((await play()).url,target);
 const count=requests;await assert.rejects(()=>plugin.media.resolvePlayback({mediaId:'22',episodeId:'12-1-2'},ctx),e=>e.code==='INVALID_ARGUMENT');assert.equal(requests,count);
});

suite('local.kanju','same-episode direct fallback on default ticket 404',async mod=>{
 let status=404,picks=0,mode='badTicket';
 const allow={id:'d',provider_id:'file',resolve_mode:'direct',url_kind:'m3u8',url:hls,label:'File'};
 const ticket={id:'t',provider_id:'ticket',resolve_mode:'parse',selected:true,url_kind:'resolve_ticket',url:'resolve://ticket1',label:'Ticket'};
 const sk=l=>JSON.stringify([l.provider_id,l.resolve_mode,l.label]);
 const host=hg(r=>{
  const u=new URL(r.url);let data;
  if(u.pathname==='/v1/playback/resolve/token1'){
   if(mode==='missingEpisode')return response(r,{}, {},404);
   data={line_options:[ticket,{...allow,locked:true,provider_id:'locked',id:'locked',url:'https://fixture.invalid/locked.m3u8'},...(mode==='noDirect'?[]:[allow])]};
  }else if(u.pathname==='/v1/playback/resolve-line'){picks++;assert.equal(r.body.json.ticket,'ticket1');return response(r,status===200?{line:{...allow,url:'https://fixture.invalid/chosen.mp4',url_kind:'mp4'}}:{}, {},status);}
  else throw Error('unexpected fixture route');
  return response(r,data);
 });
 host.crypto={digest:()=>new Uint8Array(32),hmac:()=>new Uint8Array(32),randomBytes:n=>new Uint8Array(n)};
 host.codec.utf8Encode=s=>Buffer.from(s);host.codec.hexEncode=b=>Buffer.from(b).toString('hex');
 host.storage={keys:async()=>[],get:async k=>k==='signing'?'fixture':k==='episode:one'?{token:'token1',mediaId:'work',playlistId:'variant'}:undefined};
 const p=mod.default(host);const play=serverId=>p.media.resolvePlayback({mediaId:'work',playlistId:'variant',episodeId:'one',serverId,reason:'play'},ctx);
 const auto=await play().catch(e=>({error:e.code}));
 checked([auto.streams?.[0]?.url,auto.streams?.[0]?.serverId],[hls,sk(allow)],'same-episode direct fallback on default ticket 404');
 assert.equal(picks,1);
 await assert.rejects(()=>play(sk(ticket)),e=>e.code==='NOT_FOUND');
 status=403;await assert.rejects(()=>play(),e=>e.code==='CONTENT_LOCKED');
 status=429;await assert.rejects(()=>play(),e=>e.code==='RATE_LIMITED');
 status=404;mode='noDirect';await assert.rejects(()=>play(),e=>e.code==='NOT_FOUND');
 mode='missingEpisode';await assert.rejects(()=>play(),e=>e.code==='NOT_FOUND');
 mode='badTicket';status=200;const supplied=await play();assert.equal(supplied.streams[0].url,'https://fixture.invalid/chosen.mp4');assert.equal(supplied.streams[0].serverId,sk(ticket));
 const before=picks;assert.equal((await play(sk(allow))).streams[0].url,hls);assert.equal(picks,before);
});

suite('local.ppnix','native key transform wired',async mod=>{
 const script=node({html:"infoid=42;m3u8=['01','02'];sub='en';"}), title=node({text:'Fixture (2026)'}),pic=node({attrs:{src:'/p.jpg'}});
 let requests=0;const plugin=mod.default(hg(r=>{requests++;return response(r,'detail');},()=>node({children:{
  '.product-title':[title],'script:not([src])':[script],'.product-header img.thumb':[pic]
 }})));
 const {streams,subtitles}=await plugin.media.resolvePlayback({mediaId:'/tv/42.html',playlistId:'main',episodeId:'02'},ctx);
 checked(streams[0].transforms?.key,{type:'plugin',name:'ppnix-hls-key'},'native key transform wired');
 assert.equal(streams[0].url,'https://www.ppnix.com/info/m3u8/42/02.m3u8');assert.equal(subtitles[0].format,'srt');
 const args={kind:'key',name:streams[0].transforms.key.name,url:'https://www.ppnix.com/fixture/key'};
 const plain=new Uint8Array(16).fill(230);assert.equal(plugin.transformResource({...args,url:'https://cdn.invalid/key',data:plain},ctx).data,plain);
 const sample=new TextEncoder().encode('0123456789abcdefABCDEF0123456789ab'.slice(0,32));
 const result=plugin.transformResource({...args,data:sample},ctx);checked([...result.data],[...sample.slice(0,16)]);assert.equal(result.contentType,'application/octet-stream');
 assert.throws(()=>plugin.transformResource({...args,url:'https://cdn.invalid/key',data:sample},ctx),e=>e.code==='UPSTREAM_CHANGED');
 assert.throws(()=>plugin.transformResource({...args,data:new Uint8Array(32)},ctx),e=>e.code==='UPSTREAM_CHANGED');
 assert.throws(()=>plugin.transformResource({...args,kind:'segment',data:sample},ctx),e=>e.code==='INVALID_ARGUMENT');
 assert.equal(requests,1);await assert.rejects(()=>plugin.media.resolvePlayback({mediaId:'/tv/42.html',episodeId:'03'},ctx),e=>e.code==='NOT_FOUND');
});

suite('xhamster','opaque source returns its own publisher page',async mod=>{
 const id='/videos/fixture-101', url=src+id, opaque='fixture_'.repeat(8), poster='https://posters.invalid/work.webp';
 let sources={hls:{h264:{url:opaque}},standard:{h264:[{url:opaque,quality:'720p'}]}}, requests=0;
 const plugin=mod.default(hg(r=>{
  requests++;assert.equal(r.url,url);
  return response(r,'<script>window.initials='+JSON.stringify({xplayerSettings:{sources,videoInfo:{thumbUrl:poster}}})+';</script>');
 },()=>node({children:{h1:[node({text:'Fixture'})]}})));
 const play=(mediaId=id,episodeId=id)=>plugin.media.resolvePlayback({mediaId,playlistId:'main',episodeId,reason:'play'},ctx);
 const original=await play().catch(e=>({error:e.code}));
 checked([original.streams?.[0]?.kind,original.streams?.[0]?.url],['external',url],'opaque source returns its own publisher page');
 const detail=await plugin.media.getDetail({id},ctx);assert.equal(detail.cover,poster);assert.equal(detail.playlists[0].episodes[0].id,id);
 sources={hls:{h264:{fallback:opaque}}};assert.equal((await play()).streams[0].kind,'external');
 sources={hls:{h264:{url:hls}},standard:{h264:[{url:src+'/v.mp4',quality:'720'}]}};
 const good=await play();checked(good.streams.map(s=>s.format),['hls','progressive']);assert.equal(good.streams[0].url,hls);
 sources={};await assert.rejects(()=>play(),e=>e.code==='UPSTREAM_CHANGED');
 const n=requests;
 await assert.rejects(()=>play(id,'https://other.invalid/videos/x'),e=>e.code==='INVALID_ARGUMENT');
 await assert.rejects(()=>play('/videos/fixture-102',id),e=>e.code==='INVALID_ARGUMENT');
 assert.equal(requests,n,'invalid selections must not perform I/O');
});

let failures=0;
for(const {id,marker,fn} of suites){
 try{
  const src=await fs.readFile(path.join(dir,id+'.js'),'utf8');const mod=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
  let failure=null;try{await fn(mod);}catch(e){failure=e;}
  if(expectOld){
   if(!(failure instanceof assert.AssertionError) || !failure.message.includes(marker))throw Error('expected baseline assertion: '+marker);
  }else if(failure)throw failure;
  console.log(id+' '+mod.meta.version+': '+(expectOld?'reproduced':'passed'));
 }catch(e){failures++;console.error(id+': '+String(e.message).split('\n').slice(0,3).join(' '));}
}
if(failures)process.exitCode=1;
