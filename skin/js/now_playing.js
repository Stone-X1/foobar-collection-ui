include('lib/design.js');
include('lib/interaction.js');
const fx=motion(()=>window.Repaint());
let pressed=null, escapeLatched=false;
const tf = { title: fb.TitleFormat('%title%'), info: fb.TitleFormat('[%artist%][  ·  %album%]') };
let cover=null;
let coverFor=null;
let hover='';
let buttons=[];
function requestCover(handle){
    coverFor=handle;
    cover=null;
    if(handle)utils.GetAlbumArtAsync(window.ID,handle,0);
    window.Repaint();
}
function on_get_album_art_done(handle,kind,image){
    if(kind!==0||!coverFor||!handle||!coverFor.Compare(handle))return;
    cover=image;
    window.Repaint();
}
// Keep the compact arithmetic in sync with main.txt. Native sliders remain separate panels.
function compactTransport(w){
    const d=Math.max(0,w-320);
    const seekX=44+Math.floor(d*5/8), seekEnd=w-151-Math.floor(d*53/240);
    const volumeW=84+Math.floor(d*2/15),volumeX=w-14-Math.floor(d/24)-volumeW;
    return {seekX,seekEnd,volumeX,volumeW};
}
// Shapes are drawn around their center independently from the hit rectangles.
function drawTransportMark(g,id,x,y,ink){
    if(id==='stop'){
        g.FillSolidRect(Math.floor(x)-4,Math.floor(y)-4,8,8,ink);
        return;
    }
    const toRight=id==='next';
    const tip=toRight?5:-5, tail=toRight?-5:5;
    g.FillPolygon(ink,0,[x+tail,y-6,x+tip,y,x+tail,y+6]);
    const gate=toRight?7:-9;
    g.FillSolidRect(Math.floor(x+gate),Math.floor(y)-7,2,14,ink);
}
function on_paint(gr) {
    fx.begin();
    const w=window.Width,h=window.Height,small=w<560,p=small?14:D.space.outer;
    const t=small?compactTransport(w):{seekX:Math.floor(w/4)+54,seekEnd:w-204,volumeX:w-140,volumeW:116};
    const {seekX,seekEnd,volumeX,volumeW}=t, cx=Math.round((seekX+seekEnd)/2), cy=small?22:25;
    gr.FillSolidRect(0, 0, w, h, C.chrome);
    gr.FillSolidRect(0, 0, w, 1, C.separator);
    buttons = [{ id: 'previous', x: cx - 72, y: 5, w: 36, h: 38 }, { id: 'play', x: cx - 22, y: 3, w: 44, h: 42 }, { id: 'next', x: cx + 34, y: 5, w: 36, h: 38 }, { id: 'stop', x: cx + 73, y: 5, w: 30, h: 38 }];
    const playing=fb.IsPlaying||fb.IsPaused;
    // Metadata can advance before this panel's playback notification or
    // artwork delivery. Show no cover until it matches the exact current
    // recording, even when both CUE entries share a physical file.
    const currentCoverTrack=playing&&cover&&coverFor?fb.GetNowPlaying():null;
    const displayedCover=currentCoverTrack&&coverFor.Compare(currentCoverTrack)?cover:null;
    if(small){
        const first=w-158;
        buttons=['previous','play','next','stop'].map((id,i)=>({id,x:first+i*38,y:5,w:32,h:32}));
        const left=p+40,metaW=first-left-8;
        drawCover(gr,displayedCover,p,8,32);
        text(gr,playing?tf.title.Eval():'Nothing playing',F.title,C.text,left,6,metaW,20);
        text(gr,playing?(fb.IsPaused?'Paused · ':'')+tf.info.Eval():'Select a track',F.small,C.secondary,left,26,metaW,17);
    }else{
        drawCover(gr,displayedCover,p,17,48);
        const metaW=Math.max(18,seekX-p-114);
        text(gr,playing?tf.title.Eval():'Nothing playing',F.title,C.text,p+62,17,metaW,23);
        text(gr,playing?tf.info.Eval():'Select a track to begin',F.small,C.secondary,p+62,40,metaW,20);
    }
    for (const b of buttons) {
        stateFill(gr,b,C.hover,fx.value(b.id,hover===b.id ? (pressed===b.id ? 1 : 0.65) : 0));
        const color = C.secondary, x = b.x + b.w / 2, y = cy;
        if (b.id === 'play') {
            const radius=small?13:16, points=[];
            for(let i=0;i<24;i++){
                const theta=i*Math.PI/12;
                points.push(Math.round(x+Math.cos(theta)*radius),Math.round(y+Math.sin(theta)*radius));
            }
            gr.FillPolygon(hover==='play'?C.accent:C.text,0,points);
            if (playing && !fb.IsPaused) { gr.FillSolidRect(x - 5, y - 6, 3, 12, C.chrome); gr.FillSolidRect(x + 2, y - 6, 3, 12, C.chrome); }
            else playGlyph(gr,x-4,y-7,14,C.chrome);
        }else{
            drawTransportMark(gr,b.id,x,y,color);
        }
    }
    const pos=playing?fb.PlaybackTime:0,len=playing?fb.PlaybackLength:0;
    if(small){
        const previous=buttons[0];
        if(previous.x-p>16)buttons.push({id:'now-playing',x:p,y:6,w:previous.x-p-8,h:36});
        // Leave at least 9 px of air around the native progress and volume hosts.
        text(gr,time(pos),numeral,C.secondary,Math.max(2,seekX-39),53,Math.min(32,seekX-4),21,RIGHT);
        text(gr,len?time(len):'—',numeral,C.dim,seekEnd+8,53,36,21);
        // Reserve space for '-100 dB' even when the value changes while dragging.
        // Shorten the caption, never the level or the native slider.
        const shortLabel=volumeW-48<50;
        const labelW=shortLabel?30:48;
        text(gr,shortLabel?'Vol.':'Volume',F.small,C.dim,volumeX,37,labelW,17);
        text(gr,Math.round(fb.Volume)+' dB',F.small,C.secondary,volumeX+labelW,37,volumeW-labelW,17,RIGHT);
    }else{
        const metaW=Math.max(18,seekX-p-114);
        buttons.push({id:'now-playing',x:p,y:14,w:Math.max(50,62+metaW),h:51});
        text(gr,time(pos),numeral,C.secondary,seekX-50,53,40,21,RIGHT);
        text(gr,len?time(len):'—',numeral,C.dim,seekEnd+8,53,36,21);
        text(gr,'Volume',F.small,C.dim,w-140,29,48,19);
        if(playing&&fb.IsPaused)text(gr,'Paused',F.small,C.dim,p+62,61,metaW,17);
        text(gr,Math.round(fb.Volume)+' dB',F.small,C.secondary,w-90,29,66,19,RIGHT);
    }
    fx.end();
    // Seek and volume remain separate native controls.
}
function on_mouse_move(x,y){
    const pointed=buttons.find(rect=>rectHit(rect,x,y));
    const newHover=pointed?.id??'';
    if(newHover===hover)return;
    hover=newHover;
    window.SetCursor(hover?32649:32512);
    window.Repaint();
}
function on_mouse_leave() { hover = ''; pressed=null; window.Repaint(); }
function on_mouse_lbtn_down(x,y) { const b=buttons.find(b=>rectHit(b,x,y)); pressed=b&&b.id;window.Repaint(); }
function on_mouse_lbtn_up(x, y) {
    const b = buttons.find(b => rectHit(b, x, y)), down=pressed; pressed=null;window.Repaint(); if (!b||b.id!==down) return;
    if (b.id === 'now-playing') { window.NotifyOthers('collection.now-playing', null); return; }
    if (b.id === 'play') fb.PlayOrPause(); else if (b.id === 'previous') fb.Prev(); else if (b.id === 'next') fb.Next(); else fb.Stop();
}
// Scrolling the transport must not skip a track. Use dedicated playback controls.
function on_playback_new_track(handle){
    requestCover(handle);
}
function on_playback_stop(reason){
    // Discard art when stopped, except during the host's track-transition stop.
    if(reason!==2){
        cover=null;
        coverFor=null;
    }
    invalidateTransport();
}
function invalidateTransport(){ window.Repaint(); }
function on_volume_change(){ invalidateTransport(); }
function on_playback_seek(){ invalidateTransport(); }
function on_playback_time(){ invalidateTransport(); }
function on_playback_pause(){ invalidateTransport(); }
function resetPointer() { pressed=null; hover=''; window.SetCursor(32512); window.Repaint(); }
function on_focus(focused) {
    if (!focused) { escapeLatched=false; resetPointer(); }
}
function on_key_down(key) {
    if (key !== 27) return false;
    if (escapeLatched) return true;
    if (!pressed||utils.IsKeyPressed(16)||utils.IsKeyPressed(17)||utils.IsKeyPressed(18)) return false;
    escapeLatched=true;
    resetPointer();
    return true;
}
function on_key_up(key) {
    if (key !== 27 || !escapeLatched) return false;
    escapeLatched=false;
    return true;
}
function on_size() {
    // AppKit queues the paint. The old targets are invalid in the meantime.
    buttons=[];
    resetPointer();
}
function on_script_unload() { fx.clear(); }
if (fb.IsPlaying||fb.IsPaused) requestCover(fb.GetNowPlaying());
console.log('Inner Sleeve now_playing.js loaded; native Seekbar and Volume retained');
