
'use strict';
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=process.env.SKIN_ROOT?path.resolve(process.env.SKIN_ROOT):path.resolve(__dirname,'../skin');
class List{
  constructor(all=[]){this.a=all;}
  get Count(){return this.a.length;}
  Item(i){return this.a[i];}
  Convert(){return this.a.slice();}
  CalcTotalDuration(){return this.a.reduce((s,x)=>s+x.Length,0);}
  OrderByFormat(){}
}
const titles=['First light','紙上の音','North Rooms','旧港','Circuit Ride','Last Stop','Quiet Snow','After Lunch','Greywater','Bright Rooms','Ridge','Wide Skies','Visit','Further On','Summer Street','A Winter Page','Lower Dock','Open Horizon','Vesper','South Wind','Paper Bell','Nested Paths'];
const discs=['CD 1','Disc 3','CD 10'];
const tune=titles.flatMap((album,a)=>discs.flatMap((disc,d)=>Array.from({length:3},(_,i)=>({
  album,title:['Prelude','秋草','Reprise'][i],artist:'Fixture Ensemble',edition:'Studio',
  performer:['Mira Vocal','Rowan Strings','Café Reed'][i],composer:['Dana Field','Riley North','Zoë Key'][i],
  date:String(1970+a),discnumber:disc,tracknumber:String(i+1),Length:131+i*27,
  path:'fixture://album/'+a+'/'+d+'/'+i,
  Compare(x){return x?.path===this.path;}
}))));
const nil=()=>{};
const metric=(t,f)=>Array.from(String(t)).reduce((s,x)=>s+(x.codePointAt(0)>255?1:0.55)*f.size,0);
function field(fmt,h){
  if(!h)return '';
  if(fmt.includes('$meta(artist)'))return h.performer||'';
  if(fmt.includes('Unknown artist')||fmt.includes('album artist'))return h.artist;
  if(fmt.includes('Unknown album'))return h.album;
  if(fmt.includes(' / '))return h.artist+' / '+h.album;
  if(fmt.includes('samplerate'))return 'FLAC · 44100 Hz';
  return h[fmt.match(/%([^%]+)%/)?.[1]]||'';
}
function create(width=1000,height=620,panel='browser'){
  const props=new Map();const state={writes:0,plays:0,keys:new Set(),queue:tune.slice(0,37),notifies:[]};
  const gr={CalcTextWidth:metric,EstimateLineWrap:(t)=>[t,String(t).length],DrawImage:nil,DrawRect:nil,FillPolygon:nil,FillSolidRect:nil,GdiDrawText:nil};
  const c=vm.createContext({
    console,gr, gdi:{Font:(name,size,bold)=>({name,size,bold})},handles:tune,
    fb:{
      TitleFormat(fmt){return {EvalWithMetadb(h){return field(fmt,h);},
        EvalWithMetadbs(l){return l.a.map(h=>field(fmt,h));},Eval(){return field(fmt,tune[0]);}};},
      GetLibraryItems:()=>new List(tune),GetNowPlaying:()=>c.currentTrack??tune[0],
      IsPaused:false,IsPlaying:true,PlaybackLength:210,PlaybackTime:80,Volume:-11,
      PlayOrPause(){state.plays++;},Next(){state.plays++;},Prev(){state.plays++;},Stop(){state.plays++;},
      ShowPopupMessage:nil
    },
    window:{
      Width:width,Height:height,ID:1,SetTimeout(){return 1;},ClearTimeout:nil,Repaint:nil,SetCursor:nil,
      GetProperty(key,defaultValue){return props.get(key)??defaultValue;},SetProperty(key,val){props.set(key,val);},
      NotifyOthers(name,value){state.notifies.push([name,value]);}
    },
    utils:{IsKeyPressed:k=>state.keys.has(k),GetAlbumArtAsync:nil,GetAlbumArtAsyncV2:nil},
    plman:{
      ActivePlaylist:0,PlaylistCount:1,GetPlaylistItems:()=>new List(tune.slice(0,9)),GetPlaylistName:()=>'Synthetic tape',
      GetPlaybackQueueHandles:()=>new List(state.queue),
      CreatePlaylist(){state.writes++;return -1;},InsertPlaylistItems(){state.writes++;},ExecutePlaylistDefaultAction(){state.plays++;}
    },
    FbMetadbHandleList:List
  });
  const q=src=>vm.runInContext(src,c);
  c.include=f=>q(fs.readFileSync(path.join(root,'js',f),'utf8'));
  c.include(panel+'.js');
  const paint=()=>q('on_paint(gr)');
  const tap=(k,{paintAfter=true}={})=>{const r=c.on_key_down(k);c.on_key_up(k);if(paintAfter)paint();return r;};
  if(panel==='browser')c.on_focus(true);
  paint();
  return {c,q,paint,tap,state};
}
module.exports={create};

