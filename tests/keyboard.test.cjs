
'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {create}=require('./host.cjs');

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

test('recording search keeps a compilation credit on its own track',()=>{
 const {q,state}=create(1120), run=terms=>Array.from(q('query='+JSON.stringify(terms)+';applyFilter(true);visible.map(a=>a.title)'));
 A.deepEqual(run('first light prelude mira dana'),['First light']);
 A.deepEqual(run('first light prelude riley'),[]);
 A.deepEqual(run('mira rowan'),[]);
 A.deepEqual(run('first light cafe\u0301'),['First light']);
 A.deepEqual(run('first light'),['First light']);
 A.equal(state.plays+state.writes,0);
});
