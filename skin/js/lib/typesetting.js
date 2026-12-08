// Inner Sleeve II. Use the host's actual font advance, never a character count.
const sleeveMetrics = new Map();
let sleeveSegmenter;
try { sleeveSegmenter = new Intl.Segmenter(undefined,{granularity:'grapheme'}); } catch (_) {}
function clusters(s) {
    if(sleeveSegmenter) return Array.from(sleeveSegmenter.segment(s),p=>p.segment);
    const out=[];
    for(const ch of s){
        if(out.length && (/^[\p{Mark}\uFE00-\uFE0F\u200D]$/u.test(ch)||out[out.length-1].endsWith('\u200D')))out[out.length-1]+=ch;
        else out.push(ch);
    }
    return out;
}
function advance(gr,s,font) {
    if(!s) return 0;
    let cache=sleeveMetrics.get(font);
    if(!cache) sleeveMetrics.set(font,cache=new Map());
    if(cache.has(s)) return cache.get(s);
    let px;
    if(typeof gr.CalcTextWidth==='function') px=Number(gr.CalcTextWidth(s,font));
    if(!(px>0)){
        const recipe=gr.EstimateLineWrap(s,font,65535);
        px=Number(recipe[1]);
    }
    if(cache.size>=768) cache.clear();
    cache.set(s,px);
    return px;
}
const eastAsian=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
// Keep Japanese small kana, elongation and iteration marks with their preceding text.
const noStart=/^[、。，．！？：；）〉》」』】〕〗〙〛’”｜|·.,!?:;)%\]ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶーｰ々〻ゝゞヽヾ\u31F0-\u31FF]/u;
const noEnd=/[（〈《「『【〔〖〘〚‘“(\[]$/u;
function breakHere(a,b){
    if(!a||!b)return true;
    if(noEnd.test(a)||noStart.test(b))return false;
    if(/^\s+$/u.test(a))return true;
    return eastAsian.test(a)||eastAsian.test(b)||/[-–—/｜|·]$/u.test(a);
}
function titleLines(gr,label,width,limit,font=detailTitle) {
    const s=String(label||'').trim();
    if(!s || limit<1)return [];
    const widthPx=Math.max(1,Math.floor(width)-2);
    if(advance(gr,s,font)<=widthPx)return [s];
    const gs=clusters(s), lines=[];
    let start=0;
    while(start<gs.length && lines.length<limit){
        const last=lines.length===limit-1;
        const rest=gs.slice(start).join('').trimEnd();
        if(advance(gr,rest,font)<=widthPx){lines.push(rest);break;}
        const suffix=last?'…':'';
        if(last && advance(gr,suffix,font)>widthPx)break;
        let lo=start,hi=gs.length;
        while(lo<hi){
            const t=Math.floor((lo+hi+1)/2);
            if(advance(gr,gs.slice(start,t).join('').trimEnd()+suffix,font)<=widthPx)lo=t; else hi=t-1;
        }
        // Never send an oversized grapheme to the native ellipsizer, which may
        // give it no visible glyph at all. A full-title shortcut is separate.
        if(lo===start){if(advance(gr,'…',font)<=widthPx)lines.push('…');break;}
        let end=lo;
        while(end>start&&!breakHere(gs[end-1],gs[end]))end--;
        if(end===start)end=lo; // An unbreakable word longer than the column.
        let str=gs.slice(start,end).join('').trimEnd();
        if(last) str=str.replace(/[（〈《「『【〔〖〘〚‘“(\[]+$/u,'')+suffix;
        if(str)lines.push(str);
        if(last)break;
        start=end;while(start<gs.length&&/^\s+$/u.test(gs[start]))start++;
    }
    return lines;
}
