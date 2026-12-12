
'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {create}=require('./host.cjs');

for(const [w,h] of [[320,490],[430,676],[760,540],[1120,744],[1512,744]]){
 test('Now Playing keeps a measured release link and keyboard return at '+w,()=>{
  const {q,c,tap,paint,state}=create(w,h), ink=[];
  const album='Harbour Letters — 海面与灯塔 / A Complete Recording of the Northern Suite, Second Edition'.repeat(2);
  const title='潮汐手记 — Between the River and the Sea, Movement II';
  c.currentTrack={...c.handles[0],album,title,path:'fixture://outside/1'};
  c.fb.IsPaused=true;c.gr.GdiDrawText=(s,f,color,x,y,width,height)=>ink.push({s,x,y,width,height,n:c.gr.CalcTextWidth(s,f)});
  c.on_notify_data('collection.now-playing');paint();
  const link=ink.find(t=>t.s.includes('↗'));
  A.ok(link&&link.s.startsWith('Harbour')&&link.s.endsWith('…  ↗'),JSON.stringify(link));
  A.ok(link.n<=link.width&&link.y+link.height<=h);
  A.ok(ink.some(t=>t.s==='Enter'));
  if(w>=1120)A.ok(ink.some(t=>t.s.includes('II')),'room for movement name');
  A.ok(tap(13));A.equal(q('page'),'album');A.equal(q('album.title'),album);
  tap(27);A.equal(q('page'),'playing');A.equal(state.writes+state.plays,0);
 });
}

for(const w of [375,1120]){
 test('cover arrows keep navigation in Library at '+w,()=>{
  const h=create(w),{q,tap,state}=h;A.ok(q('gridCols')>1);const cols=q('gridCols');
  A.ok(tap(39));A.equal(q('selected'),1);
  A.ok(tap(40));A.equal(q('selected'),cols+1);
  A.ok(tap(37));A.equal(q('selected'),cols);
  A.ok(tap(38));A.equal(q('selected'),0);
  A.equal(q('page'),'library');A.equal(state.plays+state.writes,0);
 });
 test('album left/right traverses real disc labels 1, 3, 10 at '+w,()=>{
  const h=create(w),{q,paint,tap,state}=h;
  q('openAlbum(visible[0]);pageEntered=0;');paint();
  const idx=()=>q('trackIndex'), disc=()=>q('discCode(album.tracks[trackIndex])');
  A.deepEqual(Array.from(q('album.discCodes')),['1','3','10']);
  A.ok(tap(39));A.equal(idx(),3);A.equal(disc(),'3');
  A.ok(tap(40));A.equal(idx(),4);A.equal(disc(),'3');
  A.ok(tap(39));A.equal(idx(),6);A.equal(disc(),'10');
  A.ok(tap(39));A.equal(idx(),6);
  A.ok(tap(37));A.equal(idx(),3);A.equal(disc(),'3');
  A.ok(tap(36));A.equal(idx(),0);A.equal(disc(),'1');
  A.ok(tap(35));A.equal(idx(),8);A.equal(disc(),'10');
  A.equal(state.plays+state.writes,0);
 });
 test('queue ownership moves its page without moving the selected cover at '+w,()=>{
  const h=create(w),{q,tap,state}=h;A.ok(tap(39));const shelf=q('selected');
  A.ok(tap(117));A.equal(q('queueOwnsKeys()'),true);A.equal(q('queueTop'),0);
  A.ok(tap(40));A.equal(q('queueTop'),1);A.equal(q('selected'),shelf);
  A.ok(tap(35));A.equal(q('queueTop+queueFrame.rows'),37);
  A.ok(tap(36));A.equal(q('queueTop'),0);
  A.ok(tap(27));A.equal(q('inspector'),false);A.equal(q('selected'),shelf);
  A.equal(state.plays+state.writes,0);
 });
}
test('both browser and transport scripts can load independently',()=>{
 const h=create(480,88,'now_playing');
 A.equal(h.state.plays,0);A.equal(h.state.notifies.length,0);
});

for(const w of [375,1120]){
 test('transport consumes only an intentional matching press at '+w,()=>{
  const {c,q,paint,state}=create(w,88,'now_playing');
  const point=id=>Array.from(q(`(()=>{const t=buttons.find(b=>b.id==='${id}');return [t.x+t.w/2,t.y+t.h/2];})()`));
  const prev=point('previous'),next=point('next'),main=point('now-playing');
  c.on_mouse_lbtn_down(...prev);c.on_mouse_lbtn_up(...next);
  A.equal(state.plays,0);
  c.on_mouse_lbtn_down(...prev);c.on_size();c.on_mouse_lbtn_up(...prev);
  A.equal(state.plays,0);paint();
  c.on_mouse_lbtn_down(...prev);c.on_mouse_lbtn_up(...prev);
  A.equal(state.plays,1);
  c.on_mouse_lbtn_down(...main);c.on_mouse_lbtn_up(...main);
  A.deepEqual(state.notifies,[['collection.now-playing',null]]);A.equal(state.plays,1);
 });
}
test('transport ignores late artwork from a different recording',()=>{
 const {c,q,state}=create(480,88,'now_playing');
 const old=c.handles[0],now=c.handles[1];
 c.currentTrack=now;c.on_playback_new_track(now);
 c.on_get_album_art_done(old,0,{Width:48,Height:48});A.equal(q('cover'),null);
 c.on_get_album_art_done(now,1,{Width:48,Height:48});A.equal(q('cover'),null);
 c.on_get_album_art_done(now,0,{Width:48,Height:48});A.equal(q('cover.Width'),48);
 c.on_playback_stop(2);A.equal(q('cover.Width'),48);
 c.on_playback_stop(1);A.equal(q('cover'),null);
 A.equal(state.plays,0);
});

function enterInfoFromKeyboard(host){
 const {q,tap,state}=host;
 state.keys.add(16);
 try{
  for(let i=0;i<16&&q('tabControl')!=='nav-inspector';i++)tap(9);
 }finally{state.keys.delete(16);}
 A.equal(q('tabControl'),'nav-inspector');tap(13);A.equal(q('inspector'),true);
}
function openBorrowingSearch(host,accept){
 const {c,state,tap}=host;
 c.utils.InputBox=()=>{
  c.on_focus(false);
  for(const key of [37,39,13,27])A.equal(c.on_key_down(key),false);
  c.on_key_up(accept?13:27);c.on_focus(true);
  if(accept)return 'Quiet Snow';
  throw Error('Canceled');
 };
 state.keys.add(17);try{tap(70);}finally{state.keys.delete(17);}
}
for(const w of [430,1120]){
 test('canceling search from Info restores its invoking control on Escape at '+w,()=>{
  const host=create(w,400),{q,tap,state}=host;
  enterInfoFromKeyboard(host);openBorrowingSearch(host,false);
  A.equal(q('inspector'),true);A.equal(tap(27),true);
  A.equal(q('inspector'),false);A.equal(q('tabControl'),'nav-inspector');
  A.equal(tap(27),false);A.equal(state.plays+state.writes,0);
 });
}
test('leaving the panel outside a modal abandons the Info return target',()=>{
 const host=create(430,400),{c,q,tap,state}=host;
 enterInfoFromKeyboard(host);c.on_focus(false);c.on_focus(true);tap(27);
 A.notEqual(q('tabControl'),'nav-inspector');A.equal(state.plays+state.writes,0);
});
test('accepting a search goes to results rather than the Info return target',()=>{
 const host=create(430,400),{q,state}=host;
 enterInfoFromKeyboard(host);openBorrowingSearch(host,true);
 A.equal(q('page'),'library');A.equal(q('inspector'),false);
 A.equal(q('visible.length'),1);A.equal(q('keyboardGrid'),true);
 A.equal(q('infoTabOrigin'),null);A.equal(state.plays+state.writes,0);
});

// A recording hit target is a queue operation, not a playlist or playback action.
function listeningFixture(w,h){
 const f=create(w,h),{c,q,paint,tap,state}=f; state.queue=[];
 function click(id){const t=q('targets.find(t=>t.id==='+JSON.stringify(id)+')');A.ok(t,id);
   const x=t.x+t.w/2,y=t.y+t.h/2;c.on_mouse_lbtn_down(x,y);c.on_mouse_lbtn_up(x,y);paint();}
 function findAlbum(){c.utils.InputBox=()=>{c.on_key_up(13);return 'Quiet Snow';};
   state.keys.add(17);try{tap(70);}finally{state.keys.delete(17);}A.equal(q('visible.length'),1);
   tap(13);A.equal(q('page'),'album');for(let i=0;i<5;i++)tap(40);}
 return {...f,click,findAlbum};
}
for(const [w,h] of [[430,540],[1120,700]])test('a queued recording does not play; a listening visit restores its cursor at '+w,()=>{
 const f=listeningFixture(w,h),{q,c,state,paint,tap,click}=f;
 c.plman.AddItemToPlaybackQueue=t=>state.queue.push(t);f.findAlbum();
 const album=q('albumIdentity(album)'),row=q('trackIndex'),scroll=q('pageScroll'),handle=q('album.tracks[trackIndex]');
 A.equal(c.on_key_down(81),true);A.equal(c.on_key_down(81),true);c.on_key_up(81);paint();
 A.equal(state.queue.length,1);A.ok(state.queue[0].Compare(handle));A.equal(q('queueReceipt.status'),'added');
 A.equal(tap(117),true);A.ok(q('queueSeen[0]').Compare(handle));A.equal(tap(27),true);
 click('nav-playing');A.equal(q('page'),'playing');tap(27);A.equal(q('page'),'album');
 A.equal(q('albumIdentity(album)'),album);A.equal(q('selectedTrack'),row);A.equal(q('trackIndex'),row);
 A.equal(q('keyboardGrid'),true);A.equal(q('pageScroll'),scroll);A.equal(state.plays+state.writes,0);
});
test('unavailable host, stale hits, and uncertain writes do not play or silently retry',()=>{
 const f=listeningFixture(430,540),{q,c,tap,paint}=f;f.findAlbum();
 A.equal(q('targets.some(t=>t.id==="queue-selected")'),false);A.equal(c.on_key_down(81),false);
 let n=0;c.plman.AddItemToPlaybackQueue=()=>{n++;};paint();
 c.window.Width=435;c.on_size();A.equal(c.on_key_down(81),false);A.equal(n,0);
 paint();f.click('queue-selected');A.equal(q('queueReceipt.status'),'unconfirmed');A.equal(n,1);
 A.equal(f.state.plays+f.state.writes,0);
});

test('volume readout fits above the native slider across compact widths without changing gain',()=>{
  const {c,paint,state}=create(320,88,'now_playing');
  let level, label, value;
  // Expose the same read-only dependency consumed by the transport.
  Object.defineProperty(c.fb,'Volume',{get:()=>level,set:()=>A.fail('unexpected volume write')});
  c.gr.GdiDrawText=(text,font,color,x,y,w,h)=>{
    const box={x,y,w,h,ink:c.gr.CalcTextWidth(text,font)};
    if(text==='Volume'||text==='Vol.')label=box;
    if(text===Math.round(level)+' dB')value=box;
  };
  for(let width=320;width<=560;width++){
    c.window.Width=width;
    c.on_size();
    const d=width-320;
    const span=84+Math.floor(d*2/15);
    const right=width-14-Math.floor(d/24);
    for(level of [-100,-99.6,-32.125,0]){
      label=value=null;
      paint();
      const at=width+' px, '+level+' dB';
      A.ok(label&&value,at);
      A.equal(label.x,right-span,at);
      A.equal(value.x+value.w,right,at);
      A.ok(label.x+label.w<=value.x&&value.y+value.h<=55,at);
      A.ok(label.ink<=label.w&&value.ink<=value.w,at);
      A.ok(value.x+value.w-value.ink-(label.x+label.ink)>=4,at);
    }
  }
  A.equal(state.plays+state.writes,0);
});
