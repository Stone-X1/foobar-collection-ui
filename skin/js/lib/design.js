// Collection's shared drawing primitives; edit the token record from design.json.
const D = {"font": "Helvetica Neue", "color": {"background": [23, 25, 27], "surface": [36, 35, 33], "text": [241, 237, 227], "secondary": [181, 176, 165], "dim": [161, 154, 137], "separator": [58, 55, 48], "hover": [44, 42, 38], "selected": [53, 48, 41], "accent": [237, 197, 149], "track": [91, 85, 73], "chrome": [17, 19, 21]}, "space": {"outer": 24, "gap": 22, "section": 72, "footer": 88}, "album": {"minCell": 142, "maxColumns": 5, "caption": 54, "wheelStep": 10}, "playlist": {"row": 34, "group": 78, "heading": 30}, "type": {"section": 20, "title": 14, "body": 14, "small": 12}, "faces": {"release": "Georgia", "digits": "Menlo"}};
const LEFT=0, CENTER=1, RIGHT=2;
const singleLine=4|32|32768;
const C={};
for(const [role,[r,g,b]] of Object.entries(D.color)){
    C[role]=0xff000000 + r*0x10000 + g*0x100 + b;
}
const F={};
for(const [role,size] of Object.entries(D.type)){
    const strong=role==='title'||role==='section';
    F[role]=gdi.Font(D.font,size,Number(strong));
}
function clamp(to,min,max){
    const capped=to>max?max:to;
    return capped<min?min:capped;
}
function text(canvas,value,face,ink,left,top,width,height,alignment=LEFT){
    if(width<=0||height<=0)return;
    canvas.GdiDrawText(value?String(value):'',face,ink,left,top,width,height,singleLine|alignment);
}
function time(seconds){
    const whole=Math.max(0,Math.trunc(seconds)), minutes=Math.floor(whole/60);
    const remaining=whole-minutes*60;
    return `${minutes}:${('0'+remaining).slice(-2)}`;
}
function rectHit(box,x,y){
    if(!box)return false;
    const horizontal=x-box.x, vertical=y-box.y;
    return horizontal>=0&&vertical>=0&&horizontal<box.w&&vertical<box.h;
}
function drawCover(canvas,cover,left,top,side,placeholder=''){
    canvas.FillSolidRect(left,top,side,side,C.surface);
    if(!cover?.Width||!cover?.Height){
        text(canvas,placeholder||'—',placeholder?F.small:F.section,C.dim,left,top,side,side,CENTER);
        return;
    }
    const widest=Math.max(cover.Width,cover.Height);
    const w=Math.max(1,Math.round(side*cover.Width/widest)), h=Math.max(1,Math.round(side*cover.Height/widest));
    canvas.DrawImage(cover,left+(side-w)/2,top+(side-h)/2,w,h,0,0,cover.Width,cover.Height);
}

// Album pairs use the same data and controls with two editorial scales.
const scales = {
    desk: { cover: 292, share: 0.32, title: 29, leading: 34, row: 37, track: 14, gap: 35 },
    sleeve: { cover: 382, share: 0.36, title: 44, leading: 49, row: 34, track: 15, gap: 36 }
};
for (const s of Object.values(scales)) {
    s.display = gdi.Font(D.faces.release,s.title,0);
    s.trackFace = gdi.Font(D.font,s.track,0);
    s.trackStrong = gdi.Font(D.font,s.track,1);
}
const numeral = gdi.Font(D.faces.digits,11,0);
const UI = { navHeight: 32, accentLine: 2, transition: 155, focusInset: 2 };
