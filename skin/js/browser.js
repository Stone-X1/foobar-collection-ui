include('lib/design.js');
include('lib/interaction.js');
include('lib/typesetting.js');
const fx = motion(()=>window.Repaint());
let pressed = null, selectedTrack = -1, pageEntered = 0, panelFocused = false, trackArea = null;
let albumTitleShortcut = null;
const density = 'sleeve';
include('lib/collection-grouping.js');

const tags = {
    artist: fb.TitleFormat('$if2(%album artist%,$if2(%artist%,Unknown artist))'),
    album: fb.TitleFormat('$if2(%album%,Unknown album)'),
    date: fb.TitleFormat('[%date%]'),
    edition: fb.TitleFormat('[%edition%]'),
    track: fb.TitleFormat('[%tracknumber%]'),
    disc: fb.TitleFormat('[%discnumber%]'),
    title: fb.TitleFormat('%title%'),
    path: fb.TitleFormat('%path%'),
    format: fb.TitleFormat('[%codec%][  ·  %samplerate% Hz][  ·  %bitrate% kbps]'),
    order: fb.TitleFormat('$num($if2(%discnumber%,1),4)|$num(%tracknumber%,5)|%path%')
};
const heading = gdi.Font(D.faces.release, 38, 0);
const roomHeading = gdi.Font(D.faces.release, 53, 0);
let libraryView = window.GetProperty('inner-sleeve.library-view','sleeves');
const detailTitle = gdi.Font(D.font, 27, 1);
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
let page = 'library', backPage = 'library', album = null, inspector = false, returnPosition = null;
let listeningVisit=null, listeningReveal=null, shelfInspection=null;
let gridAnchor = null, returnShelf = null, infoShelf = null, revealShelfSelection = false, nativeInputDepth = 0;
let modalKeys=null, modalFence=new Set(), tabControl=null, tabFrame=null, mouseInvoker=null;
const tabIDs=['nav-library','nav-playing','nav-playlist','nav-inspector','view-sleeves','view-index',
    'return-shelf-search','search','filter','sort','filter-sort','reset','empty-recovery',
    'album-title-full','locate-listening-release','album-play','album-source','track-jump','queue-selected',
    'open-now-album','now-playing-retry-cover','playing-empty-back','queue-prev','queue-next'];
const tabIDSet=new Set(tabIDs);
let shelfFrame = null, shelfCell = 0, nowAlbumFrame = null;
let libraryScroll = 0, pageScroll = 0, query = '', filter = 'all';
let sort = window.GetProperty('collection.sort', 'artist');
let library = [], visible = [], selected = 0, gridCols = 1, gridStep = 0, gridViewport = 0;
let targets = [], viewport = {}, totalHeight = 0, pointer = null, trackIndex = 0;
let playlist = [], playlistSnapshotIndex = -1, artTimer = 0, libraryTimer = 0;
const libraryTitles = new Map();
let titleWidth = 0;
const art = new Map(), requested = new Set(), pending = new Map();
const heroByFile=new Map(), heroTrackLRU=new Map();
let heroTrackID=0;
const get = (tag, h) => tags[tag].EvalWithMetadb(h);
const collectionsByKey = new Map(), collectionsByPath = new Map();
function exactRelease(h) {
    const candidates=collectionsByPath.get(get('path',h))||[];
    return candidates.find(entry=>entry.track.Compare(h));
}
const albumKey = h => {
    const found=exactRelease(h);
    if (found) return found.group.key + (found.variant ? ':'+found.variant.source : '');
    return ['artist','album','date','edition'].map(k => get(k,h)).join('\u0001');
};

// A collision means the labels ordinarily printed in the shelf really are
// indistinguishable. Leave ordinary releases and grouping rules untouched.
let editionCatalog=null, editionTwins=[], editionLabelCache=new Map(), editionTwinKeys=new Set();
const badgeText = v => String(v||'').trim().replace(/\s+/g,' ').normalize('NFC');
const labelIdentity = v => badgeText(v).toLowerCase();
function editionOrder(a,b){
    return Number(!a.date)-Number(!b.date)||collator.compare(a.date||'',b.date||'')||
        collator.compare(a.edition||'',b.edition||'')||collator.compare(a.source||'',b.source||'')||
        (a.key===b.key?0:a.key<b.key?-1:1);
}
function twinCatalog(){
    if(editionCatalog===library)return;
    editionCatalog=library;editionLabelCache.clear();editionTwinKeys.clear();
    const buckets=new Map();
    for(const a of library){
        const k=JSON.stringify([labelIdentity(a.title),labelIdentity(a.artist)]);
        if(!buckets.has(k))buckets.set(k,[]);
        buckets.get(k).push(a);
    }
    editionTwins=[...buckets.values()].filter(group=>group.length>1).map(group=>group.sort(editionOrder));
    for(const group of editionTwins)for(const a of group)editionTwinKeys.add(a.key);
}
function contrastEditionLabels(details,gr,width){
    if(details.length<2)return [];
    const spacer=details.every(s=>s.includes(' '))?' ':'';
    const tokens=details.map(s=>spacer?s.split(spacer):clusters(s));
    const minimum=Math.min(...tokens.map(t=>t.length));
    let prefix=0, suffix=0;
    while(prefix<minimum&&tokens.every(t=>labelIdentity(t[prefix])===labelIdentity(tokens[0][prefix])))prefix++;
    while(suffix<minimum-prefix&&tokens.every(t=>labelIdentity(t[t.length-suffix-1])===labelIdentity(tokens[0][tokens[0].length-suffix-1])))suffix++;
    if(prefix===minimum)return [];
    const fitted=tokens.map(t=>{
        const tail=(prefix?'… ':'')+t.slice(prefix).join(spacer);
        if(advance(gr,tail,F.small)<=width-2)return tail;
        const middle=(prefix?'… ':'')+t.slice(prefix,t.length-suffix).join(spacer)+(suffix?' …':'');
        return advance(gr,middle,F.small)<=width-2?middle:'';
    });
    return fitted.every(Boolean)&&new Set(fitted.map(labelIdentity)).size===fitted.length?fitted:[];
}
function editionLabels(gr,width){
    width=Math.floor(width);
    if(editionLabelCache.has(width))return editionLabelCache.get(width);
    const labels=new Map();
    for(const group of editionTwins){
        const raw=group.map(a=>{
            const edition=badgeText(a.edition),date=badgeText(a.date),source=badgeText(a.source);
            const sameEdition=group.filter(b=>labelIdentity(b.edition)===labelIdentity(edition));
            if(edition&&sameEdition.length===1)return edition;
            const rest=group.filter(b=>labelIdentity(b.edition)===labelIdentity(edition)&&badgeText(b.date)===date);
            return [edition,date,rest.length>1?source:''].filter(Boolean).join(' · ')||'Edition not tagged';
        });
        const fitted=raw.map(x=>titleLines(gr,x,width,1,F.small)[0]||'');
        const groups=new Map();
        fitted.forEach((v,i)=>{const k=labelIdentity(v);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);});
        const used=new Set([...groups].filter(([,indices])=>indices.length===1).map(([k])=>k));
        for(const indices of groups.values()){
            if(indices.length===1){const i=indices[0];labels.set(group[i].key,fitted[i]);continue;}
            // Preserve the actual distinguishing words instead of the shared
            // prefix where possible. Only a remaining tie gets an item number.
            const short=contrastEditionLabels(indices.map(i=>raw[i]),gr,width);
            if(short.length&&!short.some(s=>used.has(labelIdentity(s)))){
                indices.forEach((i,j)=>{used.add(labelIdentity(short[j]));labels.set(group[i].key,short[j]);});
                continue;
            }
            for(const i of indices){
                const suffix=' · item '+(i+1), room=width-Math.ceil(advance(gr,suffix,F.small))-3;
                const first=room>0?titleLines(gr,raw[i],room,1,F.small)[0]:'';
                let result=first?first+suffix:'Item '+(i+1);
                if(used.has(labelIdentity(result)))result='Item '+(i+1)+' ↗';
                used.add(labelIdentity(result));labels.set(group[i].key,result);
            }
        }
    }
    if(editionLabelCache.size>=8)editionLabelCache.clear();
    editionLabelCache.set(width,labels);
    return labels;
}
function applyFilter(reset) {
    twinCatalog();
    const prior = visible[selected]?.key;
    const keptInView = page==='library'&&keyboardGrid&&shelfTargetInView();
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    visible = library.filter(a => (filter === 'all' || a.date.startsWith(filter)) && terms.every(s => a.search.includes(s)));
    visible.sort((a, b) => (a.title === 'Unknown album') - (b.title === 'Unknown album') || (sort === 'date' ? collator.compare(b.date, a.date) : collator.compare(a[sort], b[sort]))
        || collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title) || editionOrder(a,b));
    let expiredInspection=null;
    if(shelfInspection){
        const visit=shelfInspection, live=collectionsByKey.get(visit.key);
        if(!live){expiredInspection=visit.previous;shelfInspection=null;gridAnchor=null;targets=[];}
        else{
            visit.outside=!visible.some(item=>item.key===visit.key);
            if(visit.outside)visible=[live];
        }
    }
    if (reset) {
        infoShelf=null;
        selected=0; libraryScroll=0; gridAnchor=null; shelfFrame=null;
        if(page==='library')keyboardGrid=false;
    }else{
        const same=prior===undefined?-1:visible.findIndex(a=>a.key===prior);
        selected=same>=0?same:clamp(selected,0,Math.max(0,visible.length-1));
        if(page==='library'&&same<0){keyboardGrid=false;revealShelfSelection=false;shelfFrame=null;}
        else if(keptInView)revealShelfSelection=true;
    }
    if(expiredInspection)restoreCollectionBrowse(expiredInspection);
    window.Repaint();
}

function rebuildLibrary() {
    const items = fb.GetLibraryItems();
    const fields = ['path','artist','album','date','edition','title'];
    const cols = Object.fromEntries(fields.map(k => [k,tags[k].EvalWithMetadbs(items)]));
    const rows = [];
    for (let i=0;i<items.Count;i++){
        const row={handle:items.Item(i)};
        for(const k of fields) row[k]=cols[k][i];
        rows.push(row);
    }
    library=CollectionGrouping.build(rows);
    const paths=new Map(rows.map(row=>[row.handle,row.path]));
    collectionsByKey.clear(); collectionsByPath.clear();
    function link(track,group,variant){
        const path=paths.get(track), existing=collectionsByPath.get(path)||[];
        existing.push({track,group,variant});
        collectionsByPath.set(path,existing);
    }
    for(const group of library){
        collectionsByKey.set(group.key,group);
        if(group.variants.length) {
            for(const variant of group.variants) for(const track of variant.handles) link(track,group,variant);
        }else{
            for(const track of group.handles) link(track,group,null);
        }
    }
    if (album) {
        const refreshed=collectionsByKey.get(album.key);
        if (refreshed) {
            const prior=page==='album' ? capturePosition() : null;
            setAlbum(withVariant(refreshed,album.source));
            if(prior&&!restorePosition(prior)){selectedTrack=-1;trackIndex=0;keyboardGrid=false;pageScroll=0;}
        }
        else if (!album.external) { album=null; go('library'); }
    }
    applyFilter(false);
}

function activePlaylist(index = plman.ActivePlaylist) {
    if (index < 0 || index >= plman.PlaylistCount) return [];
    return plman.GetPlaylistItems(index).Convert();
}

function releaseArtwork(a) {
    if(a.hideArtwork||!a.handles.length)return null;
    // Shelves, Index and Release all point to the same front for the same
    // edition. The track list's sort order must never choose a different cover.
    const key='release:'+albumIdentity(a);
    const cached=art.get(key);
    if(cached&&(!cached.retryAfter||Date.now()<cached.retryAfter)){
        art.delete(key);art.set(key,cached);
        return cached.image;
    }
    if(cached)art.delete(key);
    if(!requested.has(key)&&!pending.has(key)){
        const tracks=[],seen=new Set();
        for(const h of a.handles){
            const path=get('path',h);
            if(seen.has(path))continue;
            seen.add(path);tracks.push(h);
            if(tracks.length>=4)break;
        }
        pending.set(key,{key,tracks});
    }
    return null;
}

// Keep status words quiet on a shelf. In release detail, explain incomplete
// loading rather than calling an unfinished or failed fetch an absent cover.
function paintReleaseArtwork(gr,a,x,y,size,detail=false){
    const image=releaseArtwork(a);
    let status='';
    if(!image&&size>=72&&!a.hideArtwork&&a.handles.length){
        const object=art.get('release:'+albumIdentity(a));
        if(object&&!object.retryAfter)status='No cover';
        else if(detail)status=object?'Unavailable':'Loading…';
    }
    if(!image&&status==='No cover'){vacantSleeve(gr,a.title,a.date,status,x,y,size);return;}
    drawCover(gr,image,x,y,size,status);
}

function requestReleaseFront(h){
    const current=(fb.IsPlaying||fb.IsPaused)?fb.GetNowPlaying():null;
    const front=Promise.resolve().then(()=>utils.GetAlbumArtAsyncV2(window.ID,h,0));
    if(!current||!current.Compare(h))return front;
    // This native promise can wait for a later now-playing art notifier
    // when a playing file has no front. Allow the release's next candidate.
    let timer;
    const delay=new Promise(resolve=>{timer=window.SetTimeout(()=>resolve(undefined),1500);});
    return Promise.race([front,delay]).finally(()=>{if(timer)window.ClearTimeout(timer);});
}

async function fetchReleaseFront(tracks){
    let retry=false;
    for(const h of tracks){
        try{
            const data=await requestReleaseFront(h);
            if(data===undefined)retry=true;
            const image=artSize(data?.image,720);
            if(image)return {image};
        }catch(_){retry=true;}
    }
    return {image:null,retryAfter:retry?Date.now()+12000:0};
}

function trimArtCache(){
    // A shared backdrop is larger than the old per-thumb image. Limit the
    // approximate decoded pixel footprint and retain the existing count limit.
    let size=0;
    const bytes=r=>r?.image?4*r.image.Width*r.image.Height:0;
    for(const r of art.values())size+=bytes(r);
    while(art.size>72||size>48*1024*1024){
        const first=art.keys().next().value;
        size-=bytes(art.get(first));art.delete(first);
    }
}

function heroCandidates(h){
    const current=get('path',h),found=exactRelease(h);
    const members=found?(found.variant?found.variant.handles:found.group.handles):[];
    const disc=discCode(h), same=[], other=new Map(), seen=new Set([current]);
    let several=false;
    for(const t of members){
        const path=get('path',t);if(seen.has(path))continue;
        seen.add(path);
        const d=discCode(t);
        if(d===disc){if(same.length<2)same.push(t);}
        else{
            several=true;
            if(other.size<2&&!other.has(d))other.set(d,t);
        }
    }
    return {tries:[h,...same,...other.values()].slice(0,5),several,coverTitle:found?found.group.title:get('album',h)};
}
function heroKey(h){
    const family=JSON.stringify([albumKey(h),get('path',h)]);
    let group=heroByFile.get(family);
    if(!group){group=new Map();heroByFile.set(family,group);}
    // The exposed handle has no sub-song property. Compare reaches native
    // recording identity, including CUE entries behind the same file path.
    for(const [id,known] of group){
        if(!known.Compare(h))continue;
        heroTrackLRU.delete(id);heroTrackLRU.set(id,family);
        return id;
    }
    const id='hero:'+(++heroTrackID);
    group.set(id,h);heroTrackLRU.set(id,family);
    if(heroTrackLRU.size>96){
        const oldest=heroTrackLRU.keys().next().value,oldFamily=heroTrackLRU.get(oldest),tracks=heroByFile.get(oldFamily);
        heroTrackLRU.delete(oldest);tracks.delete(oldest);
        if(!tracks.size)heroByFile.delete(oldFamily);
    }
    return id;
}
function heroArtwork(h,tries){
    // Exact source + native recording. An absent/different CUE entry is not the answer.
    const key=heroKey(h);
    const cache=art.get(key);
    if(cache){
        art.delete(key);art.set(key,cache);
        return cache;
    }
    if(!requested.has(key))pending.set(key,{key,large:true,hero:tries});
    return {state:'loading',image:null};
}
function artSize(img,max){
    if(!img||!Number.isFinite(img.Width)||!Number.isFinite(img.Height)||img.Width<1||img.Height<1)return null;
    if(Math.max(img.Width,img.Height)<=max)return img;
    const scale=max/Math.max(img.Width,img.Height);
    return img.Resize(Math.max(1,Math.round(img.Width*scale)),Math.max(1,Math.round(img.Height*scale)),2);
}
async function fetchHero(tries){
    let hadError=false;
    for(const h of tries){
        try{
            const data=await utils.GetAlbumArtAsyncV2(window.ID,h,0);
            const img=artSize(data&&data.image,960);
            if(img)return {state:'ready',image:img};
        }catch(_){hadError=true;}
    }
    return {state:hadError?'error':'missing',image:null};
}

function loadArt() {
    artTimer = 0;
    let n = 0;
    for (const request of pending.values()) {
        if (++n > 4 || requested.size >= 8) break;
        pending.delete(request.key);
        requested.add(request.key);
        const work=request.hero?fetchHero(request.hero):fetchReleaseFront(request.tracks);
        work.then(result=>art.set(request.key,result))
            .catch(()=>art.set(request.key,request.hero?{state:'error',image:null}:{image:null,retryAfter:Date.now()+12000})).finally(()=>{
            requested.delete(request.key);
            trimArtCache();window.Repaint();
        });
    }
}

function albumIdentity(a){return a ? JSON.stringify([a.key,a.source||'']) : '';}
let pendingPositionPaint=null;
function recordedOccurrence(items,index){
    const handle=items[index];
    if(!handle)return null;
    let count=0,ordinal=0;
    items.forEach((candidate,i)=>{
        if(handle.Compare(candidate)){count++;if(i<index)ordinal++;}
    });
    return {handle,index,count,ordinal};
}
function findRecordedOccurrence(items,target){
    if(!target)return -1;
    const matching=[];
    items.forEach((candidate,i)=>{if(target.handle.Compare(candidate))matching.push(i);});
    return matching.length===target.count ? matching[target.ordinal] : -1;
}
function exactAlbumTrack(painted,index){
    if(page!=='album'||!album||albumIdentity(album)!==albumIdentity(painted))return -1;
    const original=painted.tracks,now=album.tracks,target=recordedOccurrence(original,index);
    if(!target)return -1;
    // A duplicate wrapper is safe only while the entire ordered snapshot
    // agrees. Unique CUE subsongs can move without changing identity.
    if(target.count>1&&(now.length!==original.length||
        !now.every((h,i)=>h.Compare(original[i]))))return -1;
    return findRecordedOccurrence(now,target);
}
let enqueueFrame=null, queuePress=false, queueReceipt=null;
function canQueueTrack(){return typeof plman.AddItemToPlaybackQueue==='function'&&typeof plman.GetPlaybackQueueHandles==='function';}
function enqueuePaintedTrack(frame) {
    if(!frame||frame!==enqueueFrame||page!=='album'||inspector||!panelFocused||
        frame.width!==window.Width||frame.height!==window.Height||
        typeof plman.AddItemToPlaybackQueue!=='function')return false;
    const i=exactAlbumTrack(frame.album,frame.index);
    if(i<0||i!==selectedTrack)return false;
    const handle=album.tracks[i], count=()=>queueHandles()?.filter(x=>x.Compare(handle)).length;
    // An attempted queue write is never retried on uncertain readback.
    const before=count();
    if(before===undefined){queueReceipt={handle,status:'unavailable'};window.Repaint();return true;}
    queueReceipt={handle,status:'unconfirmed'};
    try {plman.AddItemToPlaybackQueue(handle);}
    catch(_){window.Repaint();return true;}
    const after=count();
    if(after!==undefined&&after>before)queueReceipt={handle,status:'added'};
    window.Repaint();return true;
}
function paintQueueStrip(gr,v,main,h) {
    const y=h-34;
    gr.FillSolidRect(0,y,main,34,C.background);
    gr.FillSolidRect(v.x,y,v.w,1,C.separator);
    if(!canQueueTrack()||!album||selectedTrack<0||selectedTrack>=album.tracks.length){
        text(gr,!canQueueTrack()?'Queue is unavailable in this host':'Select a track to queue',F.small,C.dim,v.x,y+1,v.w,32);return;
    }
    const frame={album,index:selectedTrack,width:window.Width,height:window.Height};
    const track=album.tracks[selectedTrack], receipt=queueReceipt?.handle.Compare(track)?queueReceipt.status:null;
    const label=receipt==='added'?'Add again · Q':'Queue track · Q';
    const buttonW=Math.ceil(advance(gr,label,F.small))+20;
    const status=receipt==='added'?'Added to queue · ':'';
    const number=trackLabel(track),disc=discCode(track);
    const detail=(disc?discLabel(disc)+' / ':'')+number+' · '+(get('title',track)||'Untitled track');
    const message=receipt==='unconfirmed'?'Check queue in Info':receipt==='unavailable'?'Queue cannot be read':status+detail;
    text(gr,message,F.small,C.text,
        v.x,y+1,v.w-buttonW-10,32);
    enqueueFrame=frame;
    action(gr,label,v.x+v.w-buttonW,y+2,buttonW,30,()=>enqueuePaintedTrack(frame),
        {id:'queue-selected',font:F.small,align:RIGHT});
}
function locateAlbumTrack(painted,index,fromMenu=false){
    const found=exactAlbumTrack(painted,index);
    if(found<0){window.Repaint();return false;}
    selectedTrack=found;trackIndex=found;
    if(fromMenu){tabControl=null;tabFrame=null;keyboardGrid=true;}
    pendingPositionPaint={route:'album',reveal:true};
    pageEntered=0;window.Repaint();
    return true;
}
function capturePosition(){
    const items=page==='album'?album?.tracks:page==='playlist'?playlist:null;
    if(!items)return null;
    if(page==='playlist'&&(playlistSnapshotIndex!==plman.ActivePlaylist||
        playlistSnapshotIndex<0||playlistSnapshotIndex>=plman.PlaylistCount))return null;
    const place=trackKeyboardGeometry(trackIndex);
    const selected=recordedOccurrence(items,selectedTrack),focus=recordedOccurrence(items,trackIndex);
    return {route:page,identity:page==='album'?albumIdentity(album):playlistSnapshotIndex,
        playlistName:page==='playlist'&&playlistSnapshotIndex>=0?plman.GetPlaylistName(playlistSnapshotIndex):null,
        duplicateItems:[selected,focus].some(x=>x&&x.count>1)?items:null,
        selected,focus,shown:!!(place&&trackNameInView(place)),keyboardGrid,pageScroll};
}
function restorePosition(position){
    if(!position||position.route!==page)return false;
    const items=page==='album'?album?.tracks:page==='playlist'?playlist:null;
    if(!items||position.identity!==(page==='album'?albumIdentity(album):playlistSnapshotIndex))return false;
    if(page==='playlist'&&(playlistSnapshotIndex<0||
        position.playlistName!==plman.GetPlaylistName(playlistSnapshotIndex)))return false;
    const unchanged=!position.duplicateItems||(items.length===position.duplicateItems.length&&
        items.every((h,i)=>h.Compare(position.duplicateItems[i])));
    const restore=target=>target&&(target.count===1||unchanged)?findRecordedOccurrence(items,target):-1;
    selectedTrack=restore(position.selected);
    const focused=restore(position.focus);
    // Mouse selection and keyboard focus have one Enter target. Never arm a
    // fallback row if the focus record vanished but a different selection survived.
    if(focused<0)selectedTrack=-1;
    trackIndex=Math.max(0,focused);
    keyboardGrid=position.keyboardGrid&&focused>=0;
    pageScroll=position.pageScroll;
    pendingPositionPaint={route:page,reveal:focused>=0&&position.shown};
    return true;
}
function applyRestoredPositionToPaint(){
    const pending=pendingPositionPaint;
    if(!pending||pending.route!==page)return;
    pendingPositionPaint=null;
    if(pending.reveal)revealTrackForKeyboard(trackKeyboardGeometry(trackIndex));
}
function escapeDestination(){
    return page==='playing'?backPage:page==='album'&&listeningVisit?'playing':'library';
}
function escapeHint(){
    if(!panelFocused)return '';
    if(pressed)return 'Esc · Cancel press';
    if(inspector)return 'Esc · Close Info';
    if(page==='library')return '';
    const labels={library:'Library',album:'Album',playlist:'Playlist',playing:'Playing'};
    return 'Esc · '+labels[escapeDestination()];
}
function go(next) {
    if (page === next) return;
    enqueueFrame=null;
    if(!(page==='album'&&next==='playing')){
        if(page==='playing'&&next==='album'&&queueReceipt?.status==='added'){
            if(!queueHandles()?.some(h=>h.Compare(queueReceipt.handle)))queueReceipt=null;
        }else queueReceipt=null;
    }
    infoShelf=null;
    if(page==='library'&&shelfInspection)finishShelfInspection();
    const leavingPlaying=page==='playing';
    if(page==='library'&&next!=='library'){
        returnShelf={key:visible[selected]?.key,index:selected,scroll:libraryScroll,keyboardGrid,view:libraryView,
            anchor:gridAnchor,width:window.Width,height:window.Height,seen:shelfTargetInView()};
    }
    const visit=page==='album'?listeningVisit:null;
    if(page==='album'){listeningVisit=null;listeningReveal=null;}
    if(next==='playing') {
        backPage=visit?visit.backPage:page;
        returnPosition=visit?visit.position:capturePosition();
        if(visit&&backPage==='album'){
            const previous=visit.previousAlbum,live=previous&&collectionsByKey.get(previous.key);
            if(live)setAlbum(withVariant(live,previous.source));
            else if(previous?.external)album=previous;
            else{album=null;backPage='library';returnPosition=null;}
        }
    }
    // A redraw is queued, not synchronous; the outgoing page's hit zones
    // must never be callable against the newly selected route.
    shelfFrame=null;nowAlbumFrame=null;pendingPositionPaint=null;targets=[];
    tabFrame=null;tabControl=null;
    page = next;
    pressed = null; selectedTrack = -1; pageEntered = Date.now();
    pageScroll = 0;
    trackIndex = 0;
    keyboardGrid=false;
    if(next==='library'&&returnShelf){
        const i=visible.findIndex(a=>a.key===returnShelf.key);
        if(i>=0){
            selected=i; keyboardGrid=returnShelf.keyboardGrid;
            const sameView=libraryView===returnShelf.view;
            if(sameView){libraryScroll=returnShelf.scroll;gridAnchor=returnShelf.anchor;}
            const sameFrame=sameView&&returnShelf.index===i&&returnShelf.width===window.Width&&returnShelf.height===window.Height&&returnShelf.seen;
            revealShelfSelection=keyboardGrid&&!sameFrame;
        }
        returnShelf=null;
    }
    if (next === 'playlist') {
        playlistSnapshotIndex=plman.ActivePlaylist;
        playlist=activePlaylist(playlistSnapshotIndex);
    }
    if (leavingPlaying) {
        if(next==='album'||next==='playlist')restorePosition(returnPosition);
        returnPosition=null;
    }
    window.Repaint();
}

function withVariant(a, source) {
    const v = a.variants && a.variants.find(s=>s.source===source);
    return v ? {...a,source:v.source,handles:v.handles,edition:v.edition||''} : a;
}

function discCode(h){
    const raw=String(get('disc',h)||'').trim();
    const m=/^(?:(?:cd|disc|disk)\s*)?0*([1-9]\d*)(?:\s*\/\s*\d+)?$/i.exec(raw);
    return m?m[1]:raw;
}
function discLabel(code){
    if(!code)return 'Disc not tagged';
    return /^(?:disc|disk|cd)\b/i.test(code)?code:'Disc '+code;
}
function trackTag(h){return String(get('track',h)||'').trim();}
function trackSequence(tag){
    const m=/^(\d+)(?:\s*\/\s*\d+)?$/.exec(tag);
    return m&&Number.isSafeInteger(Number(m[1]))?Number(m[1]):null;
}
function trackLabel(h){
    const tag=trackTag(h), m=/^(\d+)\s*\/\s*\d+$/.exec(tag);
    return m?m[1]:tag||'–';
}
function setAlbum(a) {
    // Same handles and order for drawing/playback. Untagged rows retain
    // their natural file slots; filling the other slots from explicit track
    // numbers never inverts two clearly numbered songs on the same disc.
    const groups=new Map();
    for(const h of a.handles){const d=discCode(h);if(!groups.has(d))groups.set(d,[]);groups.get(d).push(h);}
    const codes=[...groups.keys()].sort((u,v)=>Number(!u)-Number(!v)||collator.compare(u,v));
    const tracks=[];
    for(const d of codes){
        const seq=groups.get(d).map((h,i)=>({h,n:trackSequence(trackTag(h)),p:get('path',h),i}));
        const natural=(u,v)=>collator.compare(u.p,v.p)||u.i-v.i;
        seq.sort(natural);
        const numbered=seq.filter(e=>e.n!==null).sort((u,v)=>u.n-v.n||natural(u,v));
        let next=0;
        tracks.push(...seq.map(e=>e.n===null?e.h:numbered[next++].h));
    }
    const items=new FbMetadbHandleList(tracks);
    // Two distinct CUE recordings may share a label, index tag and disc.
    // Identify only that presentation collision, not recordings by metadata.
    const labelKeys=tracks.map(t=>JSON.stringify([discCode(t),trackLabel(t),String(get('title',t)||'Untitled track').trim().normalize('NFC')]));
    const labelCounts=new Map();
    for(const label of labelKeys)labelCounts.set(label,(labelCounts.get(label)||0)+1);
    const ambiguousRows=labelKeys.map(label=>labelCounts.get(label)>1);
    album = { ...a, items, tracks, duration:items.CalcTotalDuration(), discCodes:codes,ambiguousRows };
}

function openAlbum(a) {
    if (!a) return;
    const changed=page==='album'&&albumIdentity(album)!==albumIdentity(a);
    setAlbum(a);
    if(page==='album'){selectedTrack=-1;trackIndex=0;keyboardGrid=false;pageScroll=0;}
    if(changed){tabControl=null;tabFrame=null;targets=[];pendingPositionPaint=null;pressed=null;}
    go('album');
    window.Repaint();
}

function openCurrentAlbum(painted) {
    const h=(fb.IsPlaying||fb.IsPaused)?fb.GetNowPlaying():null;
    if(page!=='playing'||!h||!painted||!painted.Compare(h)){window.Repaint();return;}
    const visit={backPage,position:returnPosition,previousAlbum:backPage==='album'?album:null};
    const hit=exactRelease(h);
    const detail=hit?withVariant(hit.group,hit.variant && hit.variant.source):
        {key:albumKey(h),artist:get('artist',h),title:get('album',h),date:get('date',h),edition:get('edition',h),handles:[h],variants:[],external:true};
    openAlbum(detail);
    listeningVisit=visit;
    listeningReveal=h;
    pendingPositionPaint=null;
    pageScroll=0;trackIndex=0;selectedTrack=-1;keyboardGrid=false;pageEntered=0;
    window.Repaint();
}

function beginShelfInspection(painted) {
    if(page!=='album'||!listeningVisit||albumIdentity(painted)!==albumIdentity(album))return;
    const entry=collectionsByKey.get(album.key);
    if(!entry)return;
    const requested={key:entry.key,source:album.source};
    go('library');
    shelfInspection={...requested,previous:{key:visible[selected]?.key,scroll:libraryScroll,
        view:libraryView,anchor:gridAnchor,keyboardGrid}};
    gridAnchor=null;
    applyFilter(false);
    selected=visible.findIndex(item=>item.key===requested.key);
    if(selected<0)return;
    shelfFrame=null;keyboardGrid=false;revealShelfSelection=true;pageEntered=0;
    window.Repaint();
}
function finishShelfInspection() {
    if(!shelfInspection)return;
    infoShelf=null;
    const prior=shelfInspection.previous;
    shelfInspection=null;targets=[];shelfFrame=null;gridAnchor=null;
    applyFilter(false);
    restoreCollectionBrowse(prior);
    window.Repaint();
}
function restoreCollectionBrowse(prior) {
    const index=prior.key===undefined?-1:visible.findIndex(a=>a.key===prior.key);
    if(index>=0)selected=index;
    keyboardGrid=index>=0&&prior.keyboardGrid;
    if(prior.view===libraryView){libraryScroll=prior.scroll;gridAnchor=prior.anchor;}
    else {libraryScroll=0;revealShelfSelection=index>=0;}
}
function openShelfEntry(painted) {
    const live=collectionsByKey.get(painted.key);
    if(!live){window.Repaint();return;}
    const visit=shelfInspection;
    const detail=visit?.key===live.key?withVariant(live,visit.source):live;
    if(visit)finishShelfInspection();
    const i=visible.findIndex(a=>a.key===live.key);
    if(i>=0)selected=i;
    openAlbum(detail);
}

function playAlbum(index) {
    if (!album || index < 0 || index >= album.tracks.length) return;
    const { items, tracks, title } = album;
    const names = new Set();
    for (let p = 0; p < plman.PlaylistCount; ++p) {
        names.add(plman.GetPlaylistName(p));
        const existing = plman.GetPlaylistItems(p);
        // Reuse an exact album playlist so playback cannot spill into another release.
        if (existing.Count === items.Count && tracks.every((h, i) => existing.Item(i).Compare(h))) {
            plman.ActivePlaylist = p;
            plman.ExecutePlaylistDefaultAction(p, index);
            return;
        }
    }
    let name = title, suffix = 2;
    while (names.has(name)) name = title + ' (' + suffix++ + ')';
    const p = plman.CreatePlaylist(plman.PlaylistCount, name);
    if (p < 0 || p >= plman.PlaylistCount) return;
    plman.InsertPlaylistItems(p, 0, items, false);
    plman.ActivePlaylist = p;
    plman.ExecutePlaylistDefaultAction(p, index);
}

function action(gr, label, x, y, w, h, run, options = {}) {
    if (w <= 0) return;
    const r = { x, y, w, h, run, context: options.context, id: options.id || label };
    targets.push(r);
    const hot = pointer && rectHit(r, pointer.x, pointer.y);
    const down = hot && pressed === r.id;
    const level = fx.value(r.id, down ? 1 : hot ? 0.65 : 0);
    if (options.fill !== false) stateFill(gr,r,C.hover,level);
    if (options.nav && options.active) gr.FillSolidRect(x+8,y+h-2,Math.max(1,w-16),1,C.secondary);
    if (options.rule) gr.FillSolidRect(x+8,y+h-2,w-16,1,options.active ? C.accent : C.separator);
    const keyW=options.keyHint?Math.ceil(advance(gr,options.keyHint,F.small))+14:0;
    text(gr, label, options.font || (options.active ? F.title : F.body), options.active || hot ? C.text : C.secondary, x+8,y,w-16-keyW,h,options.align);
    if(options.keyHint){
        if(!options.quietKey)gr.DrawRect(x+1,y+1,w-2,h-2,1,C.secondary);
        text(gr,options.keyHint,F.small,C.accent,x+w-keyW-4,y,keyW-3,h,RIGHT);
    }
}

function withNativeInput(fn,closingKey){
    const outer=!nativeInputDepth;
    const invoker=outer?(tabControl||mouseInvoker):null, armedEnter=outer&&enterLatched, armedSpace=outer&&spaceLatched;
    const originPage=page,originAlbum=page==='album'?albumIdentity(album):'';
    if(outer){modalKeys={released:new Set()};enterLatched=false;escapeLatched=false;paneLatched=false;}
    nativeInputDepth++;
    let result, failed=true;
    try{
        result=fn();failed=false;
        return result;
    }finally{
        nativeInputDepth--;
        if(outer){
            // JS Panel for Mac exposes modifiers, not isARepeat or the
            // Escape/Return hardware state. A closing key may leak repeats
            // after the native dialog returns without sending its key-up.
            const key=closingKey?.(result,failed);
            for(const vk of [key,armedEnter?13:0,armedSpace?32:0]){
                if(vk&&!modalKeys.released.has(vk))modalFence.add(vk);
            }
            modalKeys=null;
            if(invoker&&tabIDSet.has(invoker)&&originPage===page&&
                (page!=='album'||originAlbum===albumIdentity(album)))tabControl=invoker;
            window.Repaint();
        }
    }
}
function popup(x, y, items, chosen) {
    const menu = window.CreatePopupMenu();
    items.forEach(([value, label], i) => menu.AppendMenuItem(value === chosen ? 8 : 0, i + 1, label));
    const item = items[withNativeInput(()=>menu.TrackPopupMenu(x,y),(pick,failed)=>!failed&&pick>0?13:27) - 1];
    return item && item[0];
}

function chooseSort(x, y) {
    const v = popup(x, y, [['artist','Artist'],['title','Album title'],['date','Release date · newest first']], sort);
    if (v) { sort = v; window.SetProperty('collection.sort', v); applyFilter(true); }
}

function chooseFilter(x, y) {
    const decades = [...new Set(library.map(a => /^\d{3}/.exec(a.date)).filter(Boolean).map(m => m[0]))].sort().reverse();
    const v = popup(x, y, [['all','All releases'], ...decades.map(d => [d, d + '0s'])], filter);
    if (v) { filter = v; applyFilter(true); }
}

function search(origin) {
    try {
        const value = withNativeInput(()=>utils.InputBox(window.ID, 'Search album, artist or release date', 'Library search', query, true),(text,failed)=>!failed&&typeof text==='string'?13:27);
        if(typeof value!=='string')return;
        // Accepting transfers the focus to the NEW results, not the old input.
        tabControl=null;tabFrame=null;
        if(shelfInspection)finishShelfInspection();
        if(inspector)showInspector(false);
        go('library');
        if (value !== query) { query = value; applyFilter(true); }
        if(origin==='keyboard'){
            // Enter already acts on the highlighted result. Mark that target
            // after a successful search; do not require a gratuitous arrow key.
            keyboardGrid=visible.length>0;
            revealShelfSelection=keyboardGrid;
            if(!keyboardGrid)tabControl='empty-recovery';
            window.Repaint();
        }
    } catch (_) { /* Cancel preserves the current page, position and query. */ }
}

function nativeContext(x, y, handles) {
    const menu = window.CreatePopupMenu(), manager = fb.CreateContextMenuManager();
    manager.InitContext(new FbMetadbHandleList(handles));
    manager.BuildMenu(menu, 1, 10000);
    const id = withNativeInput(()=>menu.TrackPopupMenu(x,y),(pick,failed)=>!failed&&pick>0?13:27);
    if (id) manager.ExecuteByID(id - 1);
}

function scrollbar(gr, x, top, h, length, scroll) {
    if (length <= h || h < 25) return;
    const thumb = Math.max(20, h * h / length);
    gr.FillSolidRect(x, top + (h - thumb) * scroll / (length - h), 2, thumb, C.track);
}

// The two browsable forms share one release object, one filter and one scroll anchor.
function setLibraryView(next) {
    if (next===libraryView) return;
    libraryView=next;
    if(shelfInspection){
        const i=visible.findIndex(a=>a.key===shelfInspection.key);
        if(i>=0){selected=i;revealShelfSelection=true;}
    }
    window.SetProperty('inner-sleeve.library-view',next);
    window.Repaint();
}

// A scroll position is relative to the old number of columns. After returning,
// keep it when it already reveals the active row; otherwise reveal the selection
// using the recalculated dimensions, once. Mouse-opened releases keep their scroll.
function revealShelfRow(top, size, height) {
    if(!revealShelfSelection||height<=0)return;
    revealShelfSelection=false;
    if(visible[selected])
        libraryScroll=clamp(libraryScroll,Math.max(0,top+Math.min(size,height)-height),top);
}

// Focus on an unknown artwork needs its own edge. Keep the halo inside
// the visible cover so it cannot disappear behind the navigation mask.
// Shared release identity: readable catalogue cards, never made-up artwork.
const shelfTitleFace=gdi.Font(D.faces.release,17,0);
const sleeveLabelFace=gdi.Font(D.faces.release,22,0);
function vacantSleeve(gr,label,year,status,x,y,size) {
    gr.FillSolidRect(x,y,size,size,C.surface);
    if(size<100){text(gr,status,F.small,C.dim,x+4,y,size-8,size,CENTER);return;}
    const pad=Math.max(10,Math.round(size*.09)),inside=size-2*pad;
    const face=size>=190?sleeveLabelFace:shelfTitleFace,lead=size>=190?27:20;
    if(year)text(gr,year,numeral,C.dim,x+pad,y+pad,inside,17);
    const lines=titleLines(gr,label||'Untitled release',inside,2,face);
    const baseline=y+size-pad-21;
    lines.forEach((l,i)=>text(gr,l,face,C.secondary,x+pad,baseline-(lines.length-i)*lead,inside,lead));
    text(gr,status,F.small,C.dim,x+pad,baseline+3,inside,18);
}
const coverFocusHalo=0xff141316;
function drawCoverFocus(gr,x,y,cell,v) {
    const top=Math.max(y,v.y), bottom=Math.min(y+cell,v.y+v.h);
    const h=bottom-top;
    if(cell<24||h<24)return;
    gr.DrawRect(x+3,top+3,cell-6,h-6,4,coverFocusHalo);
    gr.DrawRect(x+3,top+3,cell-6,h-6,2,C.text);
}

function roomForEmptyRecovery(v) {
    return !visible.length&&library.length>0&&(query!==''||filter!=='all')&&v.h>=56;
}
function clearResults(){
    const wasKeyed=!!tabControl;
    query='';filter='all';applyFilter(true);
    if(wasKeyed){
        tabControl=null;tabFrame=null;shelfFrame=null;
        keyboardGrid=visible.length>0;revealShelfSelection=keyboardGrid;
    }
    window.Repaint();
}
function paintLibraryEmpty(gr,v) {
    const {x,y,w,h}=v;
    if(h<19)return;
    const message=library.length?(libraryView==='index'?'No matching releases':'No albums match this search or filter.'):'The media library is empty.';
    text(gr,message,F.body,C.secondary,x,y,w,Math.min(h,26));
    if(!roomForEmptyRecovery(v))return;
    const label=query?(filter==='all'?'Clear search':'Clear search and era'):'Clear era';
    const buttonW=Math.min(w,Math.ceil(advance(gr,label,F.small))+20);
    action(gr,label,x,y+30,buttonW,26,clearResults,{id:'empty-recovery',font:F.small,rule:true});
}

// Keep cover-wall density independent of the reading width of the Index.
const indexLayout = { measure:1120, adjacentColumns:1000, artistMax:350, artistShare:.36 };
function paintIndex(gr,v) {
    const withEditions=visible.some(a=>editionTwinKeys.has(a.key));
    const row = withEditions?60:48, {x,y,w,h}=v, long=w>=indexLayout.adjacentColumns;
    if (gridAnchor && (gridStep!==row || gridCols!==1)) {
        const at=visible.findIndex(a=>a.key===gridAnchor.key);
        if(at>=0) libraryScroll=(at+gridAnchor.fraction)*row;
    }
    totalHeight=visible.length*row;
    revealShelfRow(selected*row,row,h);
    libraryScroll=clamp(libraryScroll,0,Math.max(0,totalHeight-h));
    gridCols=1;gridStep=row;gridViewport=h;shelfCell=row;
    const first=Math.floor(libraryScroll/row);
    gridAnchor=visible[first]?{key:visible[first].key,fraction:libraryScroll/row-first}:null;
    const yearW=w>260?44:0, artistW=long?Math.min(indexLayout.artistMax,Math.floor(w*indexLayout.artistShare)):0;
    const editionMap=withEditions?editionLabels(gr,w-60-yearW-artistW):null;
    for(let i=first;i<visible.length;i++) {
        const a=visible[i], yy=y+i*row-libraryScroll;
        if(yy>=y+h) break;
        const top=Math.max(y,yy), end=Math.min(y+h,yy+row);
        const r={id:'index:'+a.key,x,y:top,w,h:end-top,run:()=>openShelfEntry(a),context:a.handles};
        targets.push(r);
        const hot=pointer&&rectHit(r,pointer.x,pointer.y);
        stateFill(gr,r,C.hover,fx.value(r.id,hot?(pressed===r.id?1:.75):0));
        drawCover(gr,releaseArtwork(a),x+2,yy+5,38);
        const tx=x+54, tw=w-60-yearW-artistW;
        const located=shelfInspection?.key===a.key;
        const badge=editionMap?.get(a.key);
        if(badge){
            text(gr,a.title,F.title,located?C.accent:C.text,tx,yy+(long?9:3),tw,21);
            text(gr,a.artist,long?F.body:F.small,C.secondary,long?x+w-yearW-artistW:tx,long?yy:yy+22,long?artistW-12:tw,long?row:17);
            text(gr,badge,F.small,C.secondary,tx,yy+(long?31:39),tw,17);
        }else{
            text(gr,a.title,F.title,located?C.accent:C.text,tx,yy+(long?0:4),tw,long?row:22);
            text(gr,a.artist,long?F.body:F.small,C.secondary,long?x+w-yearW-artistW:tx,long?yy:yy+24,long?artistW-12:tw,long?row:19);
        }
        if(yearW) text(gr,(a.date||'').slice(0,4),numeral,C.dim,x+w-yearW,yy,yearW,row,RIGHT);
        if(keyboardGrid&&mainPaneFocused()&&i===selected&&r.h>=24&&w>=6)gr.DrawRect(x+1,top+1,w-2,r.h-2,1,C.text);
        if(end===yy+row) gr.FillSolidRect(tx,end-1,w-54,1,C.separator);
    }
    if(!visible.length)paintLibraryEmpty(gr,v);
    scrollbar(gr,x+w+7,y,h,totalHeight,libraryScroll);
}
function sleeveLayout(w,withEditions){
    // Allocate the whole shelf. An ordinary desktop should read as five covers, not six thumbnails.
    const gap=w<420?14:w<700?18:24,preferred=w<420?148:w<700?172:196;
    const cols=Math.max(1,Math.round((w+gap)/(preferred+gap)));
    const cell=Math.max(1,Math.floor((w-(cols-1)*gap)/cols));
    const stride=cell+(withEditions?99:83);
    return {gap,cols,cell,stride,height:Math.ceil(visible.length/cols)*stride};
}
function sleeveScroll(layout,h){
    const {cols,cell,stride,height}=layout;
    let scroll=libraryScroll;
    if(gridAnchor&&(cols!==gridCols||stride!==gridStep)){
        const index=visible.findIndex(a=>a.key===gridAnchor.key);
        if(index>=0)scroll=(Math.floor(index/cols)+gridAnchor.fraction)*stride;
    }
    if(revealShelfSelection&&h>0&&visible[selected]){
        const top=Math.floor(selected/cols)*stride;
        scroll=clamp(scroll,Math.max(0,top+Math.min(cell,h)-h),top);
    }
    return clamp(scroll,0,Math.max(0,height-h));
}
function sleeveCaptionVisible(gr,release,w,h,edition,withEditions){
    const layout=sleeveLayout(w,withEditions);
    const rowTop=Math.floor(selected/layout.cols)*layout.stride-sleeveScroll(layout,h);
    const lines=titleWidth===layout.cell&&libraryTitles.has(release.key)?libraryTitles.get(release.key):
        titleLines(gr,release.title,layout.cell,2,F.title);
    const badgeTop=rowTop+layout.cell+10+lines.length*18+17;
    return rowTop+layout.cell+8>=0&&badgeTop+(edition?17:0)<=h;
}
function paintLibrary(gr, v) {
    if(libraryView==='index')return paintIndex(gr,v);
    const {x,y,w,h}=v;
    const withEditions=v.withEditions;
    const layout=sleeveLayout(w,withEditions),{gap,cols,cell,stride}=layout;
    if(titleWidth!==cell){titleWidth=cell;libraryTitles.clear();}
    const editionMap=withEditions?editionLabels(gr,cell):null;
    totalHeight=layout.height;libraryScroll=sleeveScroll(layout,h);
    revealShelfSelection=false;
    gridCols=cols;gridStep=stride;gridViewport=h;shelfCell=cell;
    const firstRow = Math.floor(libraryScroll / stride);
    const start = firstRow * cols;
    const previous = gridAnchor && visible.findIndex(a => a.key === gridAnchor.key);
    const anchor = Number.isInteger(previous) && Math.floor(previous/cols) === firstRow ? visible[previous] : visible[start];
    gridAnchor = anchor ? { key:anchor.key, fraction:libraryScroll/stride - firstRow } : null;
    for (let i = start; i < visible.length; ++i) {
        const a = visible[i], left = x + i % cols * (cell + gap);
        const top = y + Math.floor(i / cols) * stride - libraryScroll;
        if (top >= y + h) break;
        paintReleaseArtwork(gr,a,left,top,cell);
        if (!libraryTitles.has(a.key)) libraryTitles.set(a.key,titleLines(gr,a.title,cell,2,F.title));
        const lines = libraryTitles.get(a.key);
        // Read title first, then artist immediately beneath it; extra air belongs between rows.
        const located=shelfInspection?.key===a.key;
        const captionFits=(ty,th)=>!v.keepCaptionWhole||ty+th<=v.y+v.h;
        lines.forEach((line,n)=>{
            const ty=top+cell+8+n*18;
            if(captionFits(ty,18))text(gr,line,F.title,located?C.accent:C.text,left,ty,cell,18);
        });
        const artistY=top+cell+10+lines.length*18, badge=editionMap?.get(a.key);
        if(captionFits(artistY,17)){
            const year=/^\d{4}$/.test(a.date)?String(a.date):'',yrW=year?Math.ceil(advance(gr,year,numeral))+2:0;
            const fit=yrW>0&&advance(gr,a.artist,F.small)+yrW+14<=cell;
            text(gr,a.artist,F.small,C.secondary,left,artistY,fit?cell-yrW-10:cell,17);
            if(fit)text(gr,year,numeral,C.dim,left+cell-yrW,artistY,yrW,17,RIGHT);
        }
        if(badge&&captionFits(artistY+17,17))text(gr,badge,F.small,C.secondary,left,artistY+17,cell,17);
        const id = 'album:'+a.key;
        const clipTop = Math.max(y,top);
        const card = {id,x:left,y:clipTop,w:cell,h:Math.max(0,Math.min(top+cell+(badge?81:62),y+h)-clipTop),
            run:()=>openShelfEntry(a),context:a.handles};
        if(card.h<24)continue;
        targets.push(card);
        const hot = pointer && rectHit(card,pointer.x,pointer.y);
        const level = fx.value(id,pressed===id && hot ? 1 : hot ? 0.6 : 0);
        stateFill(gr, {x:left,y:top,w:cell,h:cell}, C.background, level*0.30);
        const focused = keyboardGrid && mainPaneFocused() && i===selected;
        if (focused) drawCoverFocus(gr,left,top,cell,v);
        // The play affordance is specifically hit-tested, separate from opening.
        const play = {id:id+':play',x:left+cell-48,y:top+cell-48,w:40,h:40,
            run:()=>{setAlbum(a);playAlbum(0);}};
        // A listening inspection route is for locating and reading, not
        // starting a different album with the small cover shortcut.
        if(!shelfInspection){
            if ((hot || focused) && play.y>=y && play.y+play.h<=y+h) targets.push(play);
            const playHot = pointer && rectHit(play,pointer.x,pointer.y);
            const playLevel = fx.value(play.id,hot || focused ? 1 : 0);
            stateFill(gr,play,C.background,playLevel*(pressed===play.id ? 1 : 0.88));
            if (playLevel>0.01) playGlyph(gr,play.x+15,play.y+12,16,tint(playHot?C.accent:C.text,playLevel));
        }
    }
    if(!visible.length)paintLibraryEmpty(gr,v);
    scrollbar(gr, x+w+7, y, h, totalHeight, libraryScroll);
}

const releaseCompact={display:gdi.Font(D.faces.release,26,0),leading:31};
const releaseTrackPalette={current:C.accent,hover:C.text,pending:C.track};

function paintAlbum(gr,v,current) {
    const {x,y,w,h}=v;
    if (!album) { totalHeight=0; return; }
    const a=album, scale=scales[density], wide=w>=565 && h>=420;
    const plate=wide&&w>=745&&h>=480; // Compact windows keep proven geometry.
    const compact=w<720, type=compact?releaseCompact:scale;
    const gap=plate?Math.min(72,Math.floor(w*.061)):wide?(compact?26:scale.gap):16;
    const multi=a.variants && a.variants.length>1;
    const side=plate?Math.min(scale.cover,Math.floor(w*.37)):wide?Math.min(compact?210:316,Math.floor(w*(compact?.33:.32))):Math.min(138,Math.floor(w*.31));
    const infoX=wide&&!plate?x:x+side+gap, infoW=wide&&!plate?side:w-side-gap;
    const listX=wide?x+side+gap:x, listW=wide?w-side-gap:w;
    const header=25,row=scale.row;
    const name=String(a.title||'').trim()||'Untitled release';
    const canonical=s=>s.replace(/\s/g,'');
    const compactLines=titleLines(gr,name,infoW,wide?3:2,type.display);
    const abbreviated=lines=>canonical(lines.join(''))!==canonical(name);
    // A compact release keeps the album jacket and credits side by side.
    // Only when a narrow title actually loses text, pull the title above
    // the whole strip instead of shrinking the type or hiding the cover.
    const spanTitle=!wide&&w>=246&&w<436&&abbreviated(compactLines);
    const titleX=spanTitle?x:infoX,titleW=spanTitle?w:infoW;
    const primary=spanTitle?titleLines(gr,name,titleW,3,type.display):compactLines;
    const canReadFull=typeof fb.ShowPopupMessage==='function';
    const readFull=canReadFull&&abbreviated(primary);

    const titleTop=wide&&!plate?side+22:0;
    const fullTitleY=titleTop+primary.length*type.leading+2;
    const coverOffset=spanTitle?fullTitleY+(readFull?28:10):0;
    const artistTop=spanTitle?coverOffset:fullTitleY+(readFull?24:2);
    const artists=titleLines(gr,String(a.artist||'').trim()||'Unknown artist',infoW,2,F.title);
    const edition=String(a.edition||'').trim(),date=String(a.date||'').trim();
    const catalog=[date,edition].filter(Boolean).join('  ·  ');
    const metadata=advance(gr,catalog,F.small)<=infoW-2?(catalog?[catalog]:[]):[...(date?[date]:[]),...titleLines(gr,edition,infoW,2,F.small)];
    const metadataTop=artistTop+artists.length*18+9;
    const controlsTop=metadataTop+metadata.length*17+16;
    const playLabel='▶  Play album', sourceLabel=(a.source||'Source')+'  ▾';
    const playW=Math.min(infoW+8,Math.ceil(advance(gr,playLabel,F.title))+18);
    const sourceW=Math.min(infoW+8,Math.ceil(advance(gr,sourceLabel,F.small))+18);
    const controlsTogether=!multi||!a.tracks.length||playW+sourceW+10<=infoW+8;
    const infoBottom=controlsTop+(controlsTogether?36:65);
    // Keep the text column's width while sizing the cover against the actual
    // title, edition and actions. The wide column itself does not scroll.
    const coverSize=plate?Math.min(side,h-30):wide?Math.min(side,Math.max(112,h-(multi?274:245)),Math.max(64,h-(infoBottom-side))):Math.min(side,h);
    const headerOffset=wide?0:Math.max(coverOffset+side+12,infoBottom)+20;
    const hasMap=wide && a.tracks.length>=2 && a.tracks.length<=Math.min(80,Math.floor(listW/10));
    const played=(fb.IsPlaying||fb.IsPaused)&&current?a.tracks.findIndex(t=>t.Compare(current)):-1;
    const playback=played<0?'':fb.IsPaused?'Paused':'Playing';
    // The row with the keyboard outline must agree with the overview and the
    // Jump menu. Keep playback separate and let a fresh mouse event switch modes.
    const keyboardFocus=mainPaneFocused()&&keyboardGrid&&trackIndex>=0&&trackIndex<a.tracks.length;
    const inspected=keyboardFocus?trackIndex:selectedTrack;
    const paneHeight=hasMap?123:96;
    const plateLead=plate?infoBottom+20:0;
    const listTop=wide?y+paneHeight+plateLead:y;
    const first=wide?0:headerOffset+paneHeight;
    const positions=[];
    let offset=first, disc=null;
    const multipleDiscs=a.discCodes.length>1;
    const number=trackLabel;
    const shortName=(t,i)=>(multipleDiscs?discLabel(discCode(t))+' / ':'')+number(t,i)+'  '+(get('title',t)||'Untitled track');
    const cueName=i=>(a.ambiguousRows?.[i]?'Entry '+(i+1)+' · ':'')+shortName(a.tracks[i],i);
    for(let i=0;i<a.tracks.length;i++){
        const track=a.tracks[i],d=discCode(track);
        if(multipleDiscs&&d!==disc){positions.push({top:offset,disc:discLabel(d)});offset+=header;}
        disc=d;positions.push({top:offset,track,i});offset+=row;
    }
    trackArea={wide,x:listX,y:listTop,w:listW,h:Math.max(1,y+h-listTop),positions,row};
    totalHeight=offset+12;
    const lastScroll=Math.max(0,totalHeight-trackArea.h);
    pageScroll=clamp(pageScroll,0,lastScroll);
    applyRestoredPositionToPaint();
    if(listeningReveal){
        const at=a.tracks.findIndex(track=>track.Compare(listeningReveal));
        listeningReveal=null;
        if(at>=0){trackIndex=at;revealTrackForKeyboard(trackKeyboardGeometry(at));}
    }
    const coverTop=wide?y:y-pageScroll;
    const trackTop=listTop-pageScroll;
    const infoTop=wide&&!plate?coverTop+coverSize-side:coverTop;
    paintReleaseArtwork(gr,a,x,coverTop+coverOffset,coverSize,true);
    // If revealing a deep selected track scrolls the main title out of a
    // stacked album, keep its identity in the existing fixed release header.
    trackArea.titleClipped=!wide&&pageScroll>0&&infoTop+titleTop<y;
    let titleLinesInView=0;
    primary.forEach((line,i)=>{
        const titleY=infoTop+titleTop+i*type.leading;
        if(titleY>=y&&titleY+type.leading<=y+h){
            titleLinesInView++;
            text(gr,line,type.display,C.text,titleX,titleY,titleW,type.leading);
        }
    });
    if(canReadFull&&(readFull||titleLinesInView<primary.length)){
        const openFull=()=>fb.ShowPopupMessage(name,'Release title'), fullY=infoTop+fullTitleY;
        if(readFull&&fullY>=y&&fullY+21<=y+h)
            action(gr,'Full title ↗',titleX-8,fullY,Math.min(titleW+8,98),21,openFull,{font:F.small,id:'album-title-full'});
        else albumTitleShortcut=openFull;
    }
    artists.forEach((line,i)=>text(gr,line,F.title,C.secondary,infoX,infoTop+artistTop+i*18,infoW,18));
    metadata.forEach((line,i)=>text(gr,line,F.small,C.dim,infoX,infoTop+metadataTop+i*17,infoW,17));
    const actionX=infoX-8,playerY=infoTop+controlsTop;
    if(a.tracks.length&&playerY>=y&&playerY+31<=y+h)
        action(gr,playLabel,actionX,playerY,playW,31,()=>playAlbum(0),{active:true,font:F.title,id:'album-play'});
    const sourceX=a.tracks.length&&controlsTogether?actionX+playW+10:actionX,sourceY=controlsTogether?playerY:playerY+31;
    if(multi&&sourceY>=y&&sourceY+31<=y+h)
        action(gr,sourceLabel,sourceX,sourceY,sourceW,31,(sx,sy)=>{
            const source=popup(sx,sy,a.variants.map(v=>[v.source,v.source]),a.source);
            const base=collectionsByKey.get(a.key);
            if(source&&base){setAlbum(withVariant(base,source));selectedTrack=-1;trackIndex=0;keyboardGrid=false;pageScroll=0;window.Repaint();}
        },{font:F.small,id:'album-source'});
    for(const pos of positions){
        const ry=trackTop+pos.top;
        const height=pos.disc?header:row;
        if(ry+height<=listTop||ry>=y+h)continue;
        // Do not leave the top few pixels of a title or a clickable row
        // peeking out immediately above the pinned action strip.
        if(v.queueStrip&&ry+height/2+8>y+h)continue;
        if(pos.disc)text(gr,pos.disc,F.small,C.secondary,listX+9,ry,listW-18,header);
        else{
            const onAir=pos.i===played, browsing=pos.i===inspected;
            const labels=[onAir?playback:'',browsing?'Browsing':''].filter(Boolean);
            if(labels.length&&a.ambiguousRows?.[pos.i])labels.push('Entry '+(pos.i+1));
            paintTrack(gr,trackArea,pos.track,pos.i,ry,row,onAir?current:null,i=>playAlbum(i),scale,null,labels.join(' · '));
        }
    }
    const hy=wide?y+plateLead:coverTop+headerOffset;
    if(hy+paneHeight>y&&hy<y+h){
        if(wide)gr.FillSolidRect(listX,hy,listW,paneHeight,C.background);
        const jumpLabel='Jump to track ▾',jumpW=Math.ceil(advance(gr,jumpLabel,F.small))+20;
        text(gr,'Tracklist',F.section,C.text,listX+8,hy,listW-jumpW-22,32);
        const jy=hy+1;
        if(jy>=y&&jy+29<=y+h&&a.tracks.length>1)
            action(gr,jumpLabel,listX+listW-jumpW+8,jy,jumpW,29,(sx,sy)=>{
                const names=a.tracks.map(shortName), counts=new Map();
                names.forEach(n=>counts.set(n,(counts.get(n)||0)+1));
                const items=names.map((n,i)=>[i+1,counts.get(n)>1?n+' · Entry '+(i+1):n]);
                const selected=popup(sx,sy,items,inspected>=0?inspected+1:played+1);
                if(selected)locateAlbumTrack(a,selected-1,true);
            },{font:F.small,align:RIGHT,rule:true,id:'track-jump'});
        text(gr,a.tracks.length?metaForTracks(a):'No tracks in this edition',F.small,C.dim,listX+8,hy+32,listW-16,17);
        const insideW=Math.max(1,listW-16);
        let pointing=-1;
        if(hasMap){
            const lengths=a.tracks.map(t=>Math.max(1,t.Length||0)), sum=lengths.reduce((s,n)=>s+n,0),spare=insideW-lengths.length*7;
            let prev=0,elapsed=0;
            for(let i=0;i<lengths.length;i++){
                elapsed+=lengths[i];
                const next=(i+1)*7+Math.round(spare*elapsed/sum);
                const r={id:'cue:'+i,x:listX+8+prev,y:hy+50,w:next-prev,h:24,run:()=>locateAlbumTrack(a,i)};
                const hot=!keyboardFocus&&pointer&&rectHit(r,pointer.x,pointer.y);targets.push(r);
                if(hot)pointing=i;
                const strong=hot||played===i||inspected===i;
                gr.FillSolidRect(r.x,r.y+(strong?7:9),Math.max(1,r.w-2),strong?10:6,
                    played===i?releaseTrackPalette.current:hot||inspected===i?releaseTrackPalette.hover:releaseTrackPalette.pending);
                prev=next;
            }
        }
        const labelY=hy+(hasMap?75:54);
        const cue=pointing>=0?pointing:inspected;
        const actual=played<0&&multi&&current&&(fb.IsPlaying||fb.IsPaused)?exactRelease(current):null;
        const other=actual&&actual.group.key===a.key&&actual.variant&&a.source&&actual.variant.source!==a.source?actual.variant.source:'';
        const activeText=played>=0?playback+' · '+cueName(played):other?other+(fb.IsPaused?' paused':' playing')+' · viewing '+a.source:'';
        const cueText=cue>=0&&cue!==played&&a.tracks[cue]?(cue===inspected?'Browsing · ':'')+cueName(cue):'';
        const w1=activeText&&cueText&&insideW>=385?Math.floor(insideW*.58):insideW;
        if(activeText)text(gr,activeText,F.small,C.accent,listX+8,labelY,w1,17);
        if(cueText&&(insideW>=385||!activeText)){
            const cx=activeText&&insideW>=385?listX+8+w1+10:listX+8;
            text(gr,cueText,F.small,C.text,cx,labelY,listX+listW-8-cx,17);
        }
        if(!activeText&&!cueText&&hasMap)text(gr,'Click a segment to locate its track',F.small,C.dim,listX+8,labelY,insideW,17);
        const colY=hy+paneHeight-27;
        if(a.tracks.length){
            text(gr,'Track',F.small,C.dim,listX+40,colY,listW-120,26);
            text(gr,'Time',F.small,C.dim,listX+listW-76,colY,64,26,RIGHT);
            gr.FillSolidRect(listX+8,hy+paneHeight-1,listW-8,1,C.separator);
        }
    }
    scrollbar(gr,listX+listW+7,listTop,trackArea.h,totalHeight,pageScroll);
}

function metaForTracks(a) {
    return a.tracks.length + (a.tracks.length === 1 ? ' track' : ' tracks') + '  ·  ' + time(a.duration);
}

function paintTrack(gr,v,track,i,y,row,current,play,scale=scales.desk,canSelect=null,role='') {
    const {x,w}=v, playing=current && track.Compare(current);
    const top=Math.max(y,v.y);
    const r={id:page+':track:'+i,x,y:top,w,h:Math.max(0,Math.min(y+row,v.y+v.h)-top),
        run:()=>{if(canSelect&&!canSelect(i,track))return;trackIndex=i;selectedTrack=i;window.Repaint();},double:()=>play(i,track),context:[track]};
    const hot=pointer && rectHit(r,pointer.x,pointer.y);
    const focus=mainPaneFocused() && keyboardGrid && i===trackIndex;
    const level=fx.value(r.id,hot && pressed===r.id ? 1 : hot ? 0.68 : 0);
    if(i===selectedTrack&&!(page==='album'&&mainPaneFocused()&&keyboardGrid)) {gr.FillSolidRect(x+4,top,w-4,r.h,C.selected); if(r.h>4) gr.FillSolidRect(x+4,top+2,1,r.h-4,C.secondary);}
    stateFill(gr,r,C.hover,level);
    if(focus && r.h>5) gr.DrawRect(x+2,top+2,w-4,r.h-4,1,C.text);
    if(playing && top<=y+row/2-3 && top+r.h>=y+row/2+3) gr.FillSolidRect(x+1,Math.round(y+row/2-3),3,6,C.accent);
    text(gr,trackLabel(track),numeral,playing?C.accent:C.dim,x+10,y,30,row);
    const title=get('title',track)||'Untitled track';
    // Right-align timestamps on the header grid. Leave ink inside the keyboard
    // ring and a real gutter before the duration, even for multi-hour recordings.
    const duration=time(track.Length), durationW=Math.max(42,Math.ceil(advance(gr,duration,numeral))+2);
    const durationX=x+w-12-durationW, titleW=Math.max(0,durationX-(x+40)-12);
    // This is a visible reading label, not an action. Do not draw a partial
    // label under a clipped row or change its hit area or playback callback.
    if(role&&w>=200&&r.h>=32&&top===y){
        text(gr,title,playing?scale.trackStrong:scale.trackFace,C.text,x+40,y+1,titleW,18);
        text(gr,role,F.small,playing?C.accent:C.secondary,x+40,y+18,titleW,15);
    }else text(gr,title,playing?scale.trackStrong:scale.trackFace,C.text,x+40,y,titleW,row);
    text(gr,duration,numeral,C.secondary,durationX,y,durationW,row,RIGHT);
    targets.push(r);
}

function paintPlaylist(gr, v, current) {
    const row = 34, paintedIndex=playlistSnapshotIndex, paintedCount=playlist.length;
    totalHeight = playlist.length * row;
    pageScroll = clamp(pageScroll, 0, Math.max(0, totalHeight-v.h));
    applyRestoredPositionToPaint();
    for (let i = Math.floor(pageScroll/row); i < playlist.length; ++i) {
        const y = v.y + i*row - pageScroll;
        if (y >= v.y+v.h) break;
        paintTrack(gr,v,playlist[i],i,y,row,current,
            (at,track)=>playPlaylistTrack(at,track,paintedIndex,paintedCount), scales.desk,
            (at,track)=>paintedIndex===playlistSnapshotIndex&&paintedIndex===plman.ActivePlaylist&&
                playlist.length===paintedCount&&playlist[at]&&track.Compare(playlist[at]));
    }
}

function playPlaylistTrack(i, expected=playlist[i], expectedIndex=playlistSnapshotIndex, expectedCount=playlist.length) {
    if(!expected||i<0)return;
    const active=plman.ActivePlaylist;
    // Playlist notifications can arrive before or after input and repaint.
    // For a mouse gesture, expected and expectedIndex belong to the drawn row.
    // Match the native recording (including subsong), not a title or file path.
    if(active!==playlistSnapshotIndex||active!==expectedIndex||active<0||active>=plman.PlaylistCount){refreshPlaylist(true);return;}
    const live=plman.GetPlaylistItems(active);
    if(live.Count!==expectedCount||i>=live.Count||!expected.Compare(live.Item(i))){
        refreshPlaylist(false);return; // Never retry an invalidated gesture automatically.
    }
    plman.ExecutePlaylistDefaultAction(active,i);
}

const playingTrackFace=gdi.Font(D.faces.release,34,0);
const playingCompactFace=gdi.Font(D.faces.release,25,0);

function paintHeroCover(gr,art,label,x,y,s,year=''){
    if(s<24)return;
    if(art.state==='ready'&&art.image){
        gr.FillSolidRect(x,y,s,s,C.surface);
        const img=art.image,scale=Math.min(s/img.Width,s/img.Height);
        const w=Math.max(1,Math.round(img.Width*scale)),h=Math.max(1,Math.round(img.Height*scale));
        gr.DrawImage(img,x+Math.floor((s-w)/2),y+Math.floor((s-h)/2),w,h,0,0,img.Width,img.Height);
        return;
    }
    gr.FillSolidRect(x,y,s,s,C.surface);
    const pad=Math.min(27,Math.max(7,Math.floor(s*.08))),content=s-pad*2;
    if(art.state==='missing'){vacantSleeve(gr,label,year,'No cover found',x,y,s);return;}
    const status=art.state==='missing'?'No cover found':art.state==='error'?'Cover unavailable':'Looking for cover…';
    if(s>=170&&art.state!=='loading'){
        const ls=titleLines(gr,label,content,3,playingCompactFace),top=y+Math.floor(s/2-ls.length*16-3);
        ls.forEach((line,i)=>text(gr,line,playingCompactFace,C.secondary,x+pad,top+i*32,content,32,CENTER));
        text(gr,status,F.small,C.dim,x+pad,y+s-46,content,22,CENTER);
    }else{
        text(gr,status,F.small,C.dim,x+pad,y+(s-34)/2,content,34,CENTER);
    }
}
function paintNowPlaying(gr,v,h){
    totalHeight=0;
    if(!h){
        text(gr,'Nothing playing',heading,C.text,v.x,v.y,v.w,Math.min(55,v.h));
        const back={library:'Library',album:'Album',playlist:'Playlist'}[backPage];
        if(back&&v.h>=87&&v.w>=116){
            const label='‹ Back to '+back,w=Math.min(v.w,Math.ceil(advance(gr,label,F.body))+20);
            action(gr,label,v.x-8,v.y+60,w,27,()=>go(backPage),{id:'playing-empty-back'});
        }
        return;
    }
    const roomy=v.w>=704&&v.h>=249;
    const stacked=!roomy&&v.h>=300;
    const title=String(get('title',h)||'Untitled track');
    const stackedLines=stacked?titleLines(gr,title,v.w,3,playingCompactFace):[];
    const extra=Math.max(0,stackedLines.length-2)*31;
    const artworkSize=roomy?Math.floor(Math.min(496,v.w*.45,v.h-12)):
        stacked?Math.floor(Math.min(353,v.w,v.h-158-extra)):v.h>=116&&v.w>=246?Math.floor(Math.min(148,v.w*.32,v.h-18)):0;
    const found=heroCandidates(h), release=found.coverTitle||'Untitled release';
    const hero=artworkSize?heroArtwork(h,found.tries):null;
    // Real sleeves can occupy the listening wall. A confirmed absent sleeve
    // becomes a smaller catalogue slip alongside the recording, never a 500px void.
    const missing=hero?.state==='missing',side=missing?Math.min(artworkSize,roomy?186:136):artworkSize;
    const reserve=missing&&roomy?Math.min(216,Math.floor((v.w-side)*.26)):0;
    const left=roomy?v.x+reserve:stacked?v.x+(v.w-side)/2:v.x;
    const top=roomy?v.y+(v.h-side)/2:stacked?v.y+Math.max(0,(v.h-side-151-extra)/2):v.y+Math.max(0,(v.h-side)/2);
    if(side){
        paintHeroCover(gr,hero,release,left,top,side,get('date',h));
        if(hero.state==='error'&&side>=170)
            action(gr,'Retry cover',left+(side-112)/2,top+side-23,112,21,()=>{art.delete(heroKey(h));window.Repaint();},
                {font:F.small,align:CENTER,id:'now-playing-retry-cover'});
    }
    const shift=roomy?Math.min(84,Math.floor(v.w*.072)):16,tx=stacked||!side?v.x:left+side+shift,tw=Math.max(1,v.x+v.w-tx);
    const align=stacked?CENTER:LEFT;
    const large=roomy&&v.w>=865&&v.h>=390;
    const shortest=v.h<110;
    let leading=shortest?25:large?58:roomy?41:31;
    let face=large?roomHeading:roomy?playingTrackFace:playingCompactFace;
    const capacity=()=>Math.max(1,Math.min(4,Math.floor((v.h-72)/leading)));
    let lines=stacked?stackedLines:titleLines(gr,title,tw,capacity(),face);
    // A longer work may trade one size step for its final movement name.
    if(large&&lines[lines.length-1]?.endsWith('…')){
        face=playingTrackFace;leading=41;
        lines=titleLines(gr,title,tw,capacity(),face);
    }
    const size=18+lines.length*leading+(shortest?0:24)+26;
    const ty=stacked?top+side+9:v.y+Math.max(0,Math.floor((v.h-size)/2));
    const identity=found.several?discLabel(discCode(h))+' / '+(get('track',h)||'–'):'';
    const context=[get('date',h),identity].filter(Boolean).join('  ·  ');
    if(context)text(gr,context,numeral,C.dim,tx,ty,tw,19,align);
    lines.forEach((line,i)=>text(gr,line,face,C.text,tx,ty+20+i*leading,tw,leading,align));
    const afterTitle=ty+20+lines.length*leading;
    if(!shortest)text(gr,get('artist',h)||'Unknown artist',F.title,C.secondary,tx,afterTitle,tw,22,align);
    const actionY=afterTitle+(shortest?1:24);
    const shortLabel='Open album  ↗', hintWidth=Math.ceil(advance(gr,'Enter',F.small))+14;
    const showKey=mainPaneFocused()&&tw>=Math.ceil(advance(gr,shortLabel,F.body))+20+hintWidth;
    const keyW=showKey?hintWidth:0;
    // Preserve the release identity even when the full name cannot fit.
    // Reserve the keyboard hint and arrow before measuring the title.
    const suffix='  ↗', available=tw-20-keyW-Math.ceil(advance(gr,suffix,F.body));
    const fitted=titleLines(gr,release,available,1,F.body)[0];
    const label=fitted&&fitted!=='…'?fitted+suffix:shortLabel;
    const bw=Math.min(tw,Math.ceil(advance(gr,label,F.body))+20+keyW);
    const bx=align===CENTER?tx+(tw-bw)/2:tx-8;
    if(actionY+24<=v.y+v.h&&tw>=44){
        action(gr,label,bx,actionY,bw,24,()=>openCurrentAlbum(h),{align,id:'open-now-album',quietKey:true,rule:true,keyHint:showKey?'Enter':''});
        if(showKey)nowAlbumFrame={track:h,width:window.Width,height:window.Height};
    }
}

// Keep a track and its data readable rather than putting two cramped rails beside each other.
let queueTop=0, queueFrame=null, queueCarry=0, queueClock=0, queueSeen=[], queueKeys=false;
let infoQueueLayout=null, infoFormatLayout=null, infoRowsWidth=0;
const infoRows=new Map();
function clearInfoQueue(){infoQueueLayout=null;infoRows.clear();}
// These contain rendered strings, not a recording's identity. The queue
// cache belongs to this snapshot and page, not a title, tag or file path.
function invalidateInfoText(){
    clearInfoQueue();infoFormatLayout=null;
    if(inspector)window.Repaint();
}
function infoIsFull() {
    const w=window.Width, pad=w<740?22:34;
    return window.Height<300 || w-Math.min(238,Math.floor(w*.34))-pad*2<390;
}
function queueOwnsKeys(){return inspector&&(queueKeys||infoIsFull());}
function mainPaneFocused(){return panelFocused&&!queueOwnsKeys()&&!tabControl;}
// Only a successful read can establish that the queue is empty.
let queueUnavailable=false;
function queueHandles(){
    if(typeof plman.GetPlaybackQueueHandles!=='function')return null;
    try{
        const list=plman.GetPlaybackQueueHandles(),n=list?.Count;
        if(!Number.isSafeInteger(n)||n<0)return null;
        const items=[];
        for(let i=0;i<n;i++){
            const item=list.Item(i);
            if(typeof item?.Compare!=='function')return null;
            items.push(item);
        }
        return items;
    }catch(_){return null;}
}
function sameRecording(a,b){return !!(a&&b&&a.Compare(b));}
function refreshQueue(){
    const snapshot=queueHandles(),unavailable=snapshot===null,next=snapshot??[];
    if(queueUnavailable===unavailable&&next.length===queueSeen.length&&next.every((h,i)=>sameRecording(h,queueSeen[i])))return false;
    queueUnavailable=unavailable;
    // At the top the listener is following the live head, not the old
    // first recording. Preserve the scroll anchor only when browsing below it.
    const first=queueTop>0?queueSeen[queueTop]:null;
    if(first){
        let ordinal=0, before=0;
        queueSeen.forEach((h,i)=>{if(sameRecording(h,first)){before++;if(i<queueTop)ordinal++;}});
        const matches=next.map((h,i)=>sameRecording(h,first)?i:-1).filter(i=>i>=0);
        if(matches.length===before)queueTop=matches[ordinal];
    }
    queueSeen=next;tabFrame=null;clearInfoQueue();
    return true;
}
function stopQueueWatch(){if(queueClock)window.ClearTimeout(queueClock);queueClock=0;}
function startQueueWatch(){
    if(queueClock||!inspector)return;
    queueClock=window.SetTimeout(()=>{
        queueClock=0;
        if(!inspector)return;
        if(refreshQueue())window.Repaint();
        startQueueWatch();
    },750);
}
function captureInfoShelf(){
    return {view:libraryView,catalog:library,anchor:gridAnchor,scroll:libraryScroll,
        cols:gridCols,step:gridStep,width:window.Width,height:window.Height,
        seen:keyboardGrid&&shelfTargetInView()};
}
function restoreInfoShelf(origin){
    if(!origin||origin.view!==libraryView)return false;
    const exact=origin.catalog===library&&origin.width===window.Width&&origin.height===window.Height;
    const anchor=origin.anchor&&visible.some(a=>a.key===origin.anchor.key)?origin.anchor:null;
    if(!exact&&!anchor)return false;
    gridAnchor=anchor;libraryScroll=origin.scroll;
    // Match the old geometry so the painter can reflow the old anchor
    // once if dimensions changed. The unchanged case is pixel exact.
    gridCols=exact||origin.catalog===library?origin.cols:0;
    gridStep=origin.step;
    revealShelfSelection=!exact&&origin.seen&&keyboardGrid;
    return true;
}
let infoTabOrigin=null;
function showInspector(open,focusQueue=false){
    if(open&&!inspector)infoTabOrigin=tabControl==='nav-inspector'?page:null;
    if(!open)infoTabOrigin=null;
    if(page==='library'){
        if(open&&!inspector)infoShelf=captureInfoShelf();
        const seen=keyboardGrid&&shelfTargetInView();
        if(open||!restoreInfoShelf(infoShelf))revealShelfSelection=seen;
    }else if(keyboardGrid&&(page==='album'||page==='playlist')){
        pendingPositionPaint={route:page,reveal:true};
    }
    if(!open)infoShelf=null;
    shelfFrame=null;tabFrame=null;
    inspector=open;queueKeys=open&&focusQueue;clearInfoQueue();infoFormatLayout=null;
    pressed=null;queueCarry=0;queueFrame=null;nowAlbumFrame=null;
    if(open){queueTop=0;queueSeen=[];refreshQueue();startQueueWatch();}
    else{queueSeen=[];stopQueueWatch();}
    window.Repaint();
}
function moveQueue(amount) {
    if(!queueFrame||queueFrame.rows<1)return false;
    const next=clamp(queueTop+amount,0,Math.max(0,queueSeen.length-queueFrame.rows));
    if(next===queueTop)return false;
    queueTop=next;tabFrame=null;window.Repaint();return true;
}
function queueAt(x,y) {
    return inspector&&queueFrame && x>=queueFrame.x&&x<queueFrame.right && y>=queueFrame.top&&y<queueFrame.bottom;
}
function infoFormatLines(gr,current,inner) {
    if(infoFormatLayout?.inner===inner&&
        ((!current&&!infoFormatLayout.track)||sameRecording(current,infoFormatLayout.track)))
        return infoFormatLayout.lines;
    const format=current?get('format',current)||'Format unavailable':'No active track';
    const pieces=String(format).split(/\s*·\s*/).filter(Boolean);
    const lines=[];
    let line='';
    for(const part of pieces){
        const next=line?line+'  ·  '+part:part;
        if(line&&advance(gr,next,F.body)>inner){lines.push(line);line=part;}
        else line=next;
    }
    if(line)lines.push(line);
    infoFormatLayout={track:current,inner,lines};
    return lines;
}
function queueCredit(gr,artist,album,width) {
    const sep=' · ',both=[artist,album].filter(Boolean).join(sep);
    const fit=(s,w)=>titleLines(gr,s,w,1,F.small)[0]||'';
    if(!artist||!album||advance(gr,both,F.small)<=width-5)return fit(both,width);
    const room=width-Math.ceil(advance(gr,sep,F.small))-10;
    // Keep some of both fields when the label fits; a plain ellipsis at
    // the end of a long artist otherwise erases the release completely.
    if(room<72)return fit(both,width);
    const aw=advance(gr,artist,F.small)+2,bw=advance(gr,album,F.small)+2;
    const artistRoom=Math.min(aw,Math.max(Math.floor(room*.44),room-bw));
    const a=fit(artist,artistRoom),b=fit(album,room-artistRoom);
    const short=[a,b].filter(Boolean).join(sep);
    return a&&b&&advance(gr,short,F.small)<=width-2?short:fit(both,width);
}
function queuePageLabels(gr,shown,width,digits) {
    if(infoQueueLayout?.top===queueTop&&infoQueueLayout.shown===shown&&infoQueueLayout.width===width&&infoQueueLayout.digits===digits)
        return infoQueueLayout.labels;
    if(infoRowsWidth!==width){infoRowsWidth=width;infoRows.clear();}
    const labels=[];
    for(let i=0;i<shown;i++){
        const index=queueTop+i, entry=queueSeen[index];
        let label=infoRows.get(index);
        if(!label){
            const position=String(index+1).padStart(digits,'0');
            const title=titleLines(gr,get('title',entry)||'Untitled track',width,1,F.body)[0]||'';
            const artist=get('artist',entry), release=get('album',entry);
            // The absolute ordinal already gives the queue position; no
            // repeated 'First queued' prefix stealing these credits' space.
            label={position,title,detail:queueCredit(gr,artist,release,width)};
            if(infoRows.size>=128)infoRows.delete(infoRows.keys().next().value);
            infoRows.set(index,label);
        }
        labels.push(label);
    }
    infoQueueLayout={top:queueTop,shown,width,digits,labels};
    return labels;
}
function paintInspector(gr,x,y,w,h,current,full=false) {
    const pad=16,inner=Math.max(1,w-2*pad),row=34;
    gr.FillSolidRect(x,y,w,h,full?C.background:C.surface);
    const focused=panelFocused&&queueOwnsKeys();
    if(!full){
        text(gr,'Inspector',F.section,C.text,x+pad,y+5,inner,28);
        if(panelFocused){
            const origin={library:'Library',album:'Album',playlist:'Playlist',playing:'Playing'}[page];
            text(gr,'F6 · '+(focused?origin:'Queue'),F.small,focused?C.text:C.dim,x+pad+96,y+5,inner-96,28,RIGHT);
        }
    }
    const audio=y+(full?4:38);
    text(gr,'TRACK FORMAT',F.small,C.dim,x+pad,audio,inner,17);
    const lines=infoFormatLines(gr,current,inner);
    let at=audio+18;
    for(const value of lines){if(at+20<=y+h)text(gr,value,F.body,C.secondary,x+pad,at,inner,20);at+=20;}
    const head=at+9,listTop=head+25;
    const n=queueSeen.length, rows=Math.max(0,Math.floor((y+h-6-listTop)/row));
    queueTop=clamp(queueTop,0,Math.max(0,n-rows));
    if(rows===0)queueTop=0;
    queueFrame={x,right:x+w,top:listTop,bottom:y+h,rows,row};
    if((full&&rows===0)||head+21>y+h)return;
    if(queueUnavailable){
        text(gr,'Queue unavailable',F.body,C.secondary,x+pad,head,inner,21);
        return;
    }
    const shown=Math.min(n-queueTop,rows);
    const heading=n&&shown?'QUEUE  '+(queueTop+1)+'–'+(queueTop+shown)+' / '+n:n?'QUEUE  ·  '+n:'PLAYBACK QUEUE';
    const controls=[];
    if(rows>0&&queueTop>0)controls.push(['‹ Earlier','‹','queue-prev',-rows]);
    if(rows>0&&queueTop+shown<n)controls.push(['Later ›','›','queue-next',rows]);
    const labelW=value=>Math.ceil(advance(gr,value,F.small));
    const total=compact=>controls.reduce((sum,[word,glyph])=>sum+labelW(compact?glyph:word)+24,0);
    const compact=total(false)+labelW(heading)+6>inner;
    const controlsW=total(compact),headingW=Math.max(1,inner-controlsW-(controlsW?6:0));
    text(gr,heading,F.small,focused?C.accent:C.dim,x+pad,head,headingW,21);
    let cx=x+w-pad-controlsW;
    for(const [word,glyph,id,delta] of controls){
        const label=compact?glyph:word,w=labelW(label)+20;
        action(gr,label,cx,head,w,22,()=>moveQueue(delta),{font:F.small,id,align:CENTER});
        cx+=w+4;
    }
    if(!n&&rows>0){
        text(gr,'Queue is empty',F.body,C.secondary,x+pad,listTop,inner,17);
        text(gr,'No automatic next-track preview',F.small,C.dim,x+pad,listTop+17,inner,16);
    }
    const digits=Math.max(2,String(n).length);
    const numberW=Math.ceil(advance(gr,'8'.repeat(digits),numeral))+10;
    const creditWidth=inner-numberW;
    const labels=queuePageLabels(gr,shown,creditWidth,digits);
    for(let i=0;i<labels.length;i++){
        const {position,title,detail}=labels[i],y0=listTop+i*row;
        text(gr,position,numeral,queueTop+i===0?C.accent:C.dim,x+pad,y0,numberW-4,17);
        text(gr,title,F.body,C.text,x+pad+numberW,y0,creditWidth,17);
        if(detail)text(gr,detail,F.small,C.secondary,x+pad+numberW,y0+17,creditWidth,16);
    }
}

function tabTarget(r) {
    return r&&r.w>=16&&r.h>=18&&r.x>=0&&r.y>=0&&r.x+r.w<=window.Width+1&&r.y+r.h<=window.Height+1;
}
function paintTabFocus(gr) {
    const ids=queueOwnsKeys()?['nav-inspector','queue-prev','queue-next']:tabIDs;
    const byId=new Map(targets.filter(r=>tabIDSet.has(r.id)&&tabTarget(r)).map(r=>[r.id,r]));
    const stops=ids.map(id=>byId.get(id)).filter(Boolean);
    tabFrame={route:page,width:window.Width,height:window.Height,inspector,queue:queueOwnsKeys(),stops};
    let active=stops.find(r=>r.id===tabControl);
    if(!active){
        let recovery='';
        if(tabControl==='empty-recovery')recovery='search';
        else if(inspector&&(tabControl==='queue-prev'||tabControl==='queue-next')){
            const other=tabControl==='queue-prev'?'queue-next':'queue-prev';
            // At a paging boundary the opener can disappear. Leave keyboard
            // focus on the visible way back, then Info when nothing can page.
            recovery=stops.some(r=>r.id===other)?other:'nav-inspector';
        }
        else if(page==='playing'&&(tabControl==='open-now-album'||tabControl==='now-playing-retry-cover'))
            recovery=stops.some(r=>r.id==='playing-empty-back')?'playing-empty-back':'nav-playing';
        active=stops.find(r=>r.id===recovery);
        tabControl=active?.id||null;
    }
    if(active&&panelFocused&&!nativeInputDepth)
        gr.DrawRect(active.x+1,active.y+1,active.w-2,active.h-2,1,C.text);
}
function currentTabStops(){
    return tabFrame?.route===page&&tabFrame.width===window.Width&&tabFrame.height===window.Height&&
        tabFrame.inspector===inspector&&tabFrame.queue===queueOwnsKeys()?tabFrame.stops:[];
}
function moveTab(back) {
    const stops=currentTabStops(),at=stops.findIndex(r=>r.id===tabControl);
    const next=at<0?(back?stops.length-1:0):at+(back?-1:1);
    tabControl=stops[next]?.id||null;shelfFrame=null;nowAlbumFrame=null;
    if(!tabControl&&keyboardGrid&&page==='library')revealShelfSelection=true;
    window.Repaint();
    return !!tabControl;
}

function on_paint(gr) {
    const w = window.Width, h = window.Height, p = w < 740 ? 22 : !inspector&&w>=1050?Math.round(w*.046):34;
    enqueueFrame=null;queueFrame=null;albumTitleShortcut=null;nowAlbumFrame=null;
    if(inspector&&infoIsFull()){
        targets=[];fx.begin();pending.clear();
        gr.FillSolidRect(0,0,w,h,C.background);
        const back={library:'‹ Library',album:'‹ Album',playlist:'‹ Playlist',playing:'‹ Now Playing'}[page];
        action(gr,back,8,7,138,30,()=>showInspector(false),{id:'nav-inspector',nav:true,active:true});
        paintInspector(gr,0,42,w,Math.max(0,h-42),(fb.IsPlaying||fb.IsPaused)?fb.GetNowPlaying():null,true);
        if(queueFrame?.rows===0&&h>=37){
            const status=queueUnavailable?'Queue unavailable':queueSeen.length?queueSeen.length+' queued':'Queue empty', sw=w-160;
            if(advance(gr,status,F.small)<=sw)text(gr,status,F.small,C.secondary,144,7,sw,30,RIGHT);
        }else if(!queueUnavailable&&panelFocused&&queueFrame?.rows>0&&w>=282){
            text(gr,'↑↓ Scroll · Esc Close',F.small,C.dim,144,7,w-160,30,RIGHT);
        }
        paintTabFocus(gr);fx.end();return;
    }
    const side = inspector ? Math.min(238, Math.floor(w*0.34)) : 0;
    const main = w - side;
    const compact = page === 'library' && main - 2*p < 565;
    const top = compact ? 157 : page === 'library' ? 127 : page === 'album' ? 81 : page === 'playing' ? 62 : 115;
    const current = (fb.IsPlaying||fb.IsPaused)?fb.GetNowPlaying():null;
    targets = []; trackArea = null; fx.begin();
    pending.clear();
    gr.FillSolidRect(0, 0, w, h, C.background);
    const available=Math.max(1,main-2*p);
    const measure=page==='library'&&libraryView==='index' ? Math.min(indexLayout.measure,available) : available;
    // When two sleeves can look identical, keyboard focus must identify the
    // actual edition, not just the title. Keep this in the focus rail even if
    // the card's normal caption is below the fold or the wall reflows.
    const a=page==='library'&&libraryView==='sleeves'?visible[selected]:null;
    const withEditions=!!a&&visible.some(item=>editionTwinKeys.has(item.key));
    const twin=!!a&&editionTwinKeys.has(a.key);
    // Reserve space only for a focused sleeve whose full caption will not fit.
    const shelfHeight=Math.max(0,h-top);
    const cropped=a&&keyboardGrid&&mainPaneFocused()&&shelfHeight>=24&&
        !sleeveCaptionVisible(gr,a,measure,h-top,twin,withEditions);
    const twinInRail=cropped&&twin;
    const stackBadge=twinInRail&&measure<500&&shelfHeight>=43;
    const focusRail=Math.min(shelfHeight,twinInRail?(stackBadge?43:28):cropped?26:0);
    // Below one ring plus its caption, present the selected item as a single
    // text row instead. Keep the grid geometry for arrow keys, not pointer hits.
    const textOnly=focusRail&&shelfHeight-focusRail<24;
    const queueStrip=page==='album'&&!inspector&&measure>=240&&h-top>=146?34:0;
    const v={x:p+Math.floor((available-measure)/2),y:top,w:measure,h:Math.max(1,shelfHeight-(textOnly?0:focusRail)-queueStrip),queueStrip,withEditions,keepCaptionWhole:cropped};
    viewport = v;
    if (page === 'library') {
        paintLibrary(gr,v);
        // Repaint is asynchronous. Capture the focused, readable release
        // from the frame that was actually painted, not the queued intent.
        // Full-width Info returns before this branch. A side Inspector is
        // non-modal, so a visible focus ring must still allow Enter.
        const seen=keyboardGrid&&mainPaneFocused()&&h>top&&shelfTargetInView();
        shelfFrame=seen?{key:visible[selected].key,width:w,height:h,view:libraryView}:null;
    }
    else if (page === 'album') paintAlbum(gr, v, current);
    else if (page === 'playlist') paintPlaylist(gr, v, current);
    else paintNowPlaying(gr, v, current);

    const elapsed=Date.now()-pageEntered;
    if(elapsed<UI.transition) {
        stateFill(gr,{x:v.x,y:v.y,w:v.w,h:v.h},C.background,0.20*(1-elapsed/UI.transition));
        if (!pageTimer) pageTimer=window.SetTimeout(()=>{pageTimer=0;window.Repaint();},25);
    }
    // Opaque navigation masks the top edge of the scrolling canvas.
    gr.FillSolidRect(0, 0, w, top, C.background);
    gr.FillSolidRect(0,0,w,46,C.chrome);
    gr.FillSolidRect(0,45,w,1,C.separator);
    const tight=w<470, navP=tight?12:p;
    function control(id,label,x,y,font,active,on,options={}){
        const width=options.width || Math.ceil(advance(gr,label,font))+20;
        action(gr,label,x,y,width,options.height||30,on,{id,font,active,align:options.align,nav:!options.rule,rule:options.rule});
        return width;
    }
    let nx=navP-8;
    const navGap=tight?0:7;
    const visiting=page==='album'&&listeningVisit;
    const nav=[[page==='album'&&!visiting?'‹ Library':'Library','library',()=>go('library')],
        [visiting?'‹ Playing':tight?'Playing':'Now Playing','playing',()=>go(page==='playing'?backPage:'playing')],
        ['Playlist','playlist',()=>go('playlist')]];
    for(const [label,id,on] of nav){
        const active=page===id;
        nx+=control('nav-'+id,label,nx,10,active?F.title:F.body,active,on)+navGap;
    }
    const inspectorLabel=tight?'Info':inspector?'Hide inspector':'Inspector', iw=Math.ceil(advance(gr,inspectorLabel,F.body))+20;
    control('nav-inspector',inspectorLabel,w-navP+8-iw,10,F.body,inspector,()=>showInspector(!inspector),{align:RIGHT,width:iw});
    const shortcutBack=escapeHint();
    if(page==='playing'&&h>=62){
        const backWidth=shortcutBack?Math.min(v.w,Math.ceil(advance(gr,shortcutBack,F.small))+1):0;
        const playback=current?(fb.IsPaused?'Paused':'Playing'):'Stopped';
        text(gr,playback,F.small,fb.IsPaused?C.accent:C.secondary,v.x,46,v.w-backWidth-8,16);
        if(backWidth)text(gr,shortcutBack,F.small,C.dim,v.x+v.w-backWidth,46,backWidth,16,RIGHT);
    }
    if (page === 'library'||page === 'playlist') {
        const name = page === 'library' ? 'Albums' : 'Playlist';
        const face=page==='library'&&main>=740?roomHeading:heading;
        text(gr,name,face,C.text,v.x,47,v.w,page==='library'&&main>=740?47:41);
    }
    if (page === 'library') {
        const count=visible.length+(visible.length===1?' release':' releases'), countW=Math.ceil(advance(gr,count,F.small))+14;
        const y=89, right=v.x+v.w;
        text(gr,count,F.small,C.dim,v.x,y,countW,26);
        let sx=v.x+countW+4;
        for(const [label,id] of [['Sleeves','sleeves'],['Index','index']]){
            sx+=control('view-'+id,label,sx,y-1,F.small,libraryView===id,()=>setLibraryView(id),{height:27})+2;
        }
        if(shelfInspection){
            const gy=compact?121:y, title=shelfInspection.outside?'Outside your filter':'Located release';
            const message=title+(shelfInspection.source?'  ·  '+shelfInspection.source:'');
            const backLabel=query||filter!=='all'?'‹ Results':'‹ Browse', backW=Math.ceil(advance(gr,backLabel,F.small))+20;
            const bx=right+8-backW;
            text(gr,message,F.small,C.secondary,compact?p:sx+12,gy,Math.max(1,bx-(compact?p:sx+12)),25);
            control('return-shelf-search',backLabel,bx,gy-1,F.small,false,finishShelfInspection,{height:27,width:backW});
        }else{
        const active=query||filter!=='all', fy=compact?121:y;
        const useMenu=v.w<265;
        const filterLabel=filter==='all'?'All eras ▾':filter+'0s ▾';
        const sortLabel=sort==='date'?'Newest ▾':sort==='title'?'By album ▾':'By artist ▾';
        const fw=Math.ceil(advance(gr,filterLabel,F.small))+20, sortW=Math.ceil(advance(gr,sortLabel,F.small))+20;
        function optionsMenu(x,y){
            const items=[['era','Filter by era…'],['sort','Sort releases…']];
            if(active)items.push(['reset','Reset search and era']);
            const picked=popup(x,y,items,'');
            if(picked==='era')chooseFilter(x,y);else if(picked==='sort')chooseSort(x,y);else if(picked==='reset')clearResults();
        }
        const optW=Math.ceil(advance(gr,'Options ▾',F.small))+20, controls=useMenu?optW:fw+sortW+4;
        const left=compact?p-8:sx+12, edge=right+8;
        const searchW=Math.max(1,Math.min(148,edge-left-controls-6));
        let cx=edge-controls-searchW-6;
        control('search',query||'Search…',cx,fy,F.small,!!query,search,{rule:true,width:searchW,height:26});cx+=searchW+6;
        if(useMenu)control('filter-sort','Options ▾',cx,fy,F.small,!!active,optionsMenu,{rule:true,width:optW,height:26});
        else{
            control('filter',filterLabel,cx,fy,F.small,filter!=='all',chooseFilter,{rule:true,width:fw,height:26});
            control('sort',sortLabel,cx+fw+4,fy,F.small,sort!=='artist',chooseSort,{rule:true,width:sortW,height:26});
        }
        if(active&&!useMenu&&!roomForEmptyRecovery(v))control('reset','Reset',right-47,52,F.small,false,clearResults,{height:25});
        }
    } else if (page === 'playlist' && plman.ActivePlaylist < plman.PlaylistCount) {
        text(gr, plman.GetPlaylistName(plman.ActivePlaylist) + '  ·  ' + playlist.length + ' tracks', F.small, C.dim, p, 87, v.w, 18);
    } else if (page === 'album' && album) {
        // A narrow visit scrolls past the cover/title to expose the track.
        // Keep the album identity in the fixed header when that title is gone.
        const pinned=trackArea?.titleClipped;
        const hasShelf=visiting&&collectionsByKey.has(album.key), label='Collection ↗';
        const affordance=hasShelf?Math.ceil(advance(gr,label,F.small))+20:0, drawn=album;
        const fullLabel='Full title ↗', fullWidth=albumTitleShortcut&&h>=75?Math.ceil(advance(gr,fullLabel,F.small))+20:0;
        const canShowFull=fullWidth>0&&v.w>affordance+fullWidth+36;
        const reservation=affordance+(canShowFull?fullWidth+4:0);
        const backWidth=shortcutBack?Math.ceil(advance(gr,shortcutBack,F.small))+7:0;
        const showBack=backWidth&&v.w-reservation-backWidth>=75;
        text(gr,pinned?album.title||'Untitled release':'Release',pinned?F.title:F.small,
             pinned?C.text:C.secondary,p,51,Math.max(1,v.w-reservation-(showBack?backWidth:0)),24);
        if(showBack)text(gr,shortcutBack,F.small,C.dim,p+v.w-reservation-backWidth,51,backWidth-4,24,RIGHT);
        if(canShowFull)control('album-title-full',fullLabel,main-p+8-reservation,51,F.small,false,
            albumTitleShortcut,{height:24,width:fullWidth});
        if(hasShelf)control('locate-listening-release',label,main-p+8-affordance,51,F.small,false,
            ()=>beginShelfInspection(drawn),{height:24,width:affordance});
    }
    if(queueStrip)paintQueueStrip(gr,v,main,h);
    if(focusRail&&(!textOnly||canOpenFocusedRelease())){
        const railY=textOnly?top+Math.floor((shelfHeight-focusRail)/2):h-focusRail;
        if(textOnly)targets=targets.filter(t=>!t.id.startsWith('album:'));
        gr.FillSolidRect(0,textOnly?top:railY,main,textOnly?shelfHeight:focusRail,C.background);
        if(canOpenFocusedRelease()){
            const keyW=Math.ceil(advance(gr,'Enter',F.small))+4;
            const ident=Math.max(1,v.w-keyW-12);
            const credit=width=>queueCredit(gr,a.artist,a.title,width);
            gr.FillSolidRect(v.x,railY,v.w,1,C.separator);
            if(twinInRail){
                const stacked=stackBadge,editionW=stacked?ident:Math.floor(ident*.47);
                // Fit the sibling labels as a set at the right width so the
                // part which distinguishes them (or the stable item number)
                // remains visible, rather than truncating the shared prefix.
                const badge=editionLabels(gr,editionW).get(a.key);
                const width=stacked?v.w:ident-editionW-12;
                text(gr,credit(width),F.small,C.text,v.x,railY+1,width,stacked?20:focusRail-1);
                if(badge)text(gr,badge,F.small,C.secondary,stacked?v.x:v.x+ident-editionW,
                    railY+(stacked?21:1),editionW,stacked?20:focusRail-1,stacked?LEFT:RIGHT);
                text(gr,'Enter',F.small,C.accent,v.x+v.w-keyW,railY+(stacked?21:1),keyW,stacked?20:focusRail-1,RIGHT);
            }else{
                text(gr,credit(ident),F.small,C.text,v.x,railY+1,ident,focusRail-1);
                text(gr,'Enter',F.small,C.accent,v.x+v.w-keyW,railY+1,keyW,focusRail-1,RIGHT);
            }
        }
    }
    if (inspector) paintInspector(gr, main, top, side, h-top, current);
    paintTabFocus(gr);fx.end();
    if (pending.size && requested.size<8 && !artTimer) artTimer = window.SetTimeout(loadArt, 12);
}

let keyboardGrid=false, enterLatched=false, escapeLatched=false, paneLatched=false, spaceLatched=false, pageTimer=0;
function targetAt(x,y) {
    for(let i=targets.length-1;i>=0;--i) if(rectHit(targets[i],x,y)) return targets[i];
    return null;
}
function on_mouse_move(x,y) {
    const before=pointer && targetAt(pointer.x,pointer.y);
    pointer={x,y};
    const after=targetAt(x,y);
    if(before!==after || keyboardGrid) {
        if(!queueOwnsKeys()&&after?.id!=='nav-inspector'&&!queueAt(x,y))keyboardGrid=false;
        window.SetCursor(after?32649:32512);window.Repaint();
    }
}
function on_mouse_leave() {pointer=null;pressed=null;window.Repaint();}
function on_focus(focused) {
    panelFocused=focused;nowAlbumFrame=null;
    if(!focused){
        // Our modal borrows focus without closing Info.
        queuePress=false;
        if(!nativeInputDepth)infoTabOrigin=null;
        pressed=null;enterLatched=false;escapeLatched=false;paneLatched=false;spaceLatched=false;
    }
    window.Repaint();
}
function on_mouse_lbtn_down(x,y) {
    infoTabOrigin=null;
    const target=targetAt(x,y);pressed=target&&target.id;
    tabControl=null;modalFence.clear();shelfFrame=null;
    if(inspector&&!infoIsFull()&&target?.id!=='nav-inspector'){
        if(queueAt(x,y)||target?.id.startsWith('queue-'))queueKeys=true;
        else {queueKeys=false;keyboardGrid=false;}
    }else if(!inspector&&target?.id!=='nav-inspector'){
        // Listening is a temporary destination. Keep the album's keyboard
        // cursor in its return snapshot when the navigation bar is clicked.
        const retainsTrack=page==='album'&&selectedTrack>=0&&
            (target?.id==='nav-playing'||target?.id==='queue-selected');
        if(!retainsTrack)keyboardGrid=false;
    }
    window.Repaint();
}
function on_mouse_lbtn_up(x,y) {
    const target=targetAt(x,y), down=pressed;
    pressed=null;
    if(target && target.id===down){
        mouseInvoker=target.id;
        try{target.run(x,y);}finally{mouseInvoker=null;}
    }
    window.Repaint();
}
function on_mouse_lbtn_dblclk(x,y) { const target = targetAt(x,y); if (target && target.double) target.double(); }
function on_mouse_rbtn_up(x,y) {
    const target = targetAt(x,y);
    if (!target || !target.context) return false;
    nativeContext(x,y,target.context); return true;
}
// A release gesture belongs to one painted layout, even if the same play
// button returns under the pointer after a resize or scroll.
function invalidateSleeveHits(){
    if(page!=='library'||libraryView!=='sleeves')return;
    if(pressed?.startsWith('album:'))pressed=null;
    targets=targets.filter(t=>!t.id.startsWith('album:'));
    shelfFrame=null;
}
function scrollBy(delta) {
    pageEntered=0;
    if(page==='library'){
        const next=clamp(libraryScroll+delta,0,Math.max(0,totalHeight-viewport.h));
        if(next!==libraryScroll){infoShelf=null;invalidateSleeveHits();}
        libraryScroll=next;
    }else pageScroll = clamp(pageScroll + delta,0,Math.max(0,totalHeight-(trackArea ? trackArea.h : viewport.h)));
    window.Repaint();
}
function on_mouse_scroll(delta, x, y) {
    if (!Number.isFinite(delta)) return false;
    if(queueAt(x,y)){
        queueCarry-=delta;
        const moves=Math.trunc(queueCarry/queueFrame.row);
        if(moves){queueCarry-=moves*queueFrame.row;moveQueue(moves);}
        return true;
    }
    if(inspector&&(infoIsFull()||x>window.Width-Math.min(238,Math.floor(window.Width*.34))))return true;
    if(page==='album' && trackArea && trackArea.wide && x<trackArea.x) return true;
    scrollBy(-delta); return true;
}
function on_mouse_wheel(step) {
    if(pointer&&queueAt(pointer.x,pointer.y)){moveQueue(-step);return;}
    if(inspector&&infoIsFull())return;
    if(page==='album' && trackArea && trackArea.wide && pointer && pointer.x<trackArea.x) return; scrollBy(-step*26); }
function trackKeyboardGeometry(i) {
    if(i<0)return null;
    if(page==='album'){
        const entry=trackArea&&trackArea.positions.find(r=>r.i===i);
        return entry&&trackArea.h>0?{top:entry.top,row:trackArea.row,height:trackArea.h}:null;
    }
    return viewport.h>0?{top:i*34,row:34,height:viewport.h}:null;
}
function revealTrackForKeyboard(place) {
    if(!place)return;
    const {top,row,height}=place;
    pageScroll=clamp(pageScroll,Math.max(0,top+Math.min(row,height)-height),top);
}
function trackNameInView(place) {
    const center=place.top+Math.min(place.row,place.height)/2;
    return center>=pageScroll&&center<pageScroll+place.height;
}
function shelfTargetInView() {
    if(!visible[selected]||!gridStep||!shelfCell||gridViewport<24)return false;
    const row=Math.floor(selected / gridCols)*gridStep;
    const center=row+Math.min(shelfCell,gridViewport)/2;
    const end=libraryScroll+gridViewport;
    const overlap=Math.min(end,row+shelfCell)-Math.max(libraryScroll,row);
    return center>=libraryScroll&&center<end&&overlap>=Math.min(24,shelfCell);
}
function canOpenFocusedRelease() {
    return mainPaneFocused()&&keyboardGrid&&shelfFrame&&shelfFrame.key===visible[selected]?.key
        &&shelfFrame.width===window.Width&&shelfFrame.height===window.Height
        &&shelfFrame.view===libraryView&&shelfTargetInView();
}
function on_key_up(key) {
    if(!nativeInputDepth&&key===81&&queuePress){queuePress=false;return true;}
    if(nativeInputDepth){
        if(key===13||key===27||key===32)modalKeys?.released.add(key);
        return false;
    }
    if(modalFence.delete(key)){if(key===13)enterLatched=false;if(key===32)spaceLatched=false;return true;}
    if(!panelFocused)return false;
    if(key===32&&spaceLatched){spaceLatched=false;return true;}
    if(key===27&&escapeLatched){escapeLatched=false;return true;}
    if(key===117&&paneLatched){paneLatched=false;return true;}
    if(key!==13||!enterLatched)return false;
    enterLatched=false;
    return true;
}
function on_key_down(key){
    if(!panelFocused||nativeInputDepth)return false;
    const ctrl=utils.IsKeyPressed(17),shift=utils.IsKeyPressed(16),alt=utils.IsKeyPressed(18);
    if(!ctrl&&!shift&&!alt&&modalFence.has(key))return true;
    if(![13,27,32,16,17,18].includes(key))modalFence.clear(); // A distinct input starts a new gesture.
    if(key===9&&!ctrl&&!alt)return moveTab(shift);
    if(key===70&&ctrl&&!shift&&!alt){search('keyboard');return true;}
    if(ctrl||shift||alt)return false;
    if(key===81&&page==='album'&&!inspector&&!tabControl){
        if(queuePress)return true;
        if(!enqueuePaintedTrack(enqueueFrame))return false;
        queuePress=true;return true;
    }
    // F6 takes the reader to the queue without arming any playback. In a
    // split window another F6 returns keyboard control to the main pane.
    if(key===117){
        if(paneLatched)return true;
        paneLatched=true;tabControl=null;tabFrame=null;
        if(!inspector)showInspector(true,true);
        else if(!infoIsFull()){
            queueKeys=!queueKeys;shelfFrame=null;nowAlbumFrame=null;
            if(!queueKeys&&keyboardGrid&&page==='library'&&shelfTargetInView())revealShelfSelection=true;
            window.Repaint();
        }
        return true;
    }
    if(key===27){
        if(escapeLatched)return true;
        if(!pressed&&!inspector&&page==='library'&&!shelfInspection)return false;
        // One handled key press closes one layer. Repeat key-down callbacks
        // have the same VK as the original; release (or blur) re-arms Esc.
        escapeLatched=true;
        if(pressed){pressed=null;window.Repaint();return true;}
        if(inspector){
            const returnToInfo=infoTabOrigin===page;
            tabControl=null;tabFrame=null;showInspector(false);
            if(returnToInfo)tabControl='nav-inspector';
            return true;
        }
        if(page==='library'&&shelfInspection){tabControl=null;finishShelfInspection();return true;}
        go(escapeDestination());return true;
    }
    if((key===13&&enterLatched)||(key===32&&spaceLatched))return true;
    if(tabControl&&(key===13||key===32)){
        if(key===13)enterLatched=true;else spaceLatched=true;
        const target=currentTabStops().find(r=>r.id===tabControl);
        if(!target){window.Repaint();return true;}
        if(target.id==='search')search('keyboard');
        else target.run(target.x+target.w/2,target.y+target.h/2);
        return true;
    }
    if(tabControl&&[35,36,37,38,39,40].includes(key)){
        tabControl=null;shelfFrame=null;nowAlbumFrame=null;window.Repaint();
    }
    if(queueOwnsKeys()){
        if(key===13){enterLatched=true;return true;} // Queue is read-only; no track plays.
        if(key===38||key===40||key===35||key===36){
            queueKeys=true;
            moveQueue(key===38?-1:key===40?1:key===35?queueSeen.length:-queueSeen.length);return true;
        }
        return false;
    }
    if(page==='playing'&&key===13){
        const frame=nowAlbumFrame,current=(fb.IsPlaying||fb.IsPaused)?fb.GetNowPlaying():null;
        if(!frame||!current||frame.width!==window.Width||frame.height!==window.Height||!frame.track.Compare(current))return false;
        enterLatched=true;
        openCurrentAlbum(frame.track);
        return true;
    }
    if (page==='library'&&visible.length) {
        if(key===13){
            enterLatched=true;
            if(canOpenFocusedRelease())openShelfEntry(visible[selected]);
            else{
                // Same two-step keyboard handoff as the track list. If no
                // visible ring can be trusted, select/reveal, never open yet.
                infoShelf=null;keyboardGrid=true;revealShelfSelection=true;
                pageEntered=0;window.Repaint();
            }
            return true;
        }
        const cols=Math.max(1,gridCols),last=visible.length-1,firstCol=selected%cols===0;
        let target=selected;
        if(key===36)target=0;
        else if(key===35)target=last;
        else if(key===38&&selected>=cols)target=selected-cols;
        else if(key===40&&Math.floor(selected/cols)<Math.floor(last/cols))target=Math.min(last,selected+cols);
        else if(key===37&&libraryView!=='index'){if(!firstCol)target--;}
        else if(key===39&&libraryView!=='index'){if((selected+1)%cols!==0)target=Math.min(last,selected+1);}
        else if(key!==38&&key!==40)return false;
        infoShelf=null;selected=target;keyboardGrid=true;
        if(libraryView==='sleeves'&&editionTwinKeys.has(visible[selected]?.key))revealShelfSelection=true;
        const top=Math.floor(selected/cols)*gridStep;
        libraryScroll=clamp(libraryScroll,Math.max(0,top+Math.min(gridStep,gridViewport)-gridViewport),top);
        window.Repaint();return true;
    }
    if(page==='album'||page==='playlist'){
        const items=page==='album'&&album?album.tracks:playlist;
        if(!items.length)return false;
        if(listeningReveal&&[13,35,36,37,38,39,40].includes(key)){if(key===13)enterLatched=true;return true;}
        if(key===13){
            enterLatched=true;
            if(pendingPositionPaint||!(keyboardGrid||selectedTrack>=0)||trackIndex<0||trackIndex>=items.length)return true;
            const place=trackKeyboardGeometry(trackIndex);
            if(!place||!trackNameInView(place)){
                // Scrolling is not choosing. Reveal the same track before an
                // explicit second Enter can play it, including before repaint.
                keyboardGrid=true;
                revealTrackForKeyboard(place);
                pageEntered=0;
                window.Repaint();
                return true;
            }
            if(page==='album')playAlbum(trackIndex);else playPlaylistTrack(trackIndex);
            return true;
        }
        if(pendingPositionPaint&&[35,36,37,38,39,40].includes(key))return true;
        const last=items.length-1;
        if(key===36)trackIndex=0;
        else if(key===35)trackIndex=last;
        else if(key===38||key===40)trackIndex=clamp(trackIndex+(key===38?-1:1),0,last);
        else if((key===37||key===39)&&page==='album'&&album.discCodes.length>1){
            const code=discCode(items[trackIndex]),idx=album.discCodes.indexOf(code),goal=album.discCodes[idx+(key===37?-1:1)];
            if(goal!==undefined)trackIndex=items.findIndex(t=>discCode(t)===goal);
        }else return false;
        keyboardGrid=true;
        if(page==='album')selectedTrack=trackIndex;
        revealTrackForKeyboard(trackKeyboardGeometry(trackIndex));pageEntered=0;
        window.Repaint();return true;
    }
    return false;
}
function on_notify_data(name) {
    if(name!=='collection.now-playing')return;
    // A click on the transport's track identity is a navigation request,
    // not a mutation of whatever page lies behind Info. The compact Info
    // canvas would otherwise continue hiding the newly requested view.
    if(inspector)showInspector(false);
    go(page==='playing'?backPage:'playing');
}
function on_size() { invalidateSleeveHits();enqueueFrame=null;nowAlbumFrame=null;tabFrame=null;window.Repaint(); }
function refreshPlaybackPresentation() {
    nowAlbumFrame=null;
    // The uncovered Library's painted Tab stops do not depend on the playing track.
    // Do not mistake the redraw gap for the end of its keyboard route.
    // Queue controls and Now Playing may change; keep their existing invalidation.
    if(inspector||page!=='library')tabFrame=null;
    if(inspector)refreshQueue();
    window.Repaint();
}
function on_playback_new_track() { refreshPlaybackPresentation(); }
function on_playback_stop() { refreshPlaybackPresentation(); }
function on_playback_pause() { window.Repaint(); }
// An active row belongs to a recording, not a row number. A playlist edit
// must never make a previously armed Enter play whichever song slid into it.
function retainedPlaylistIndex(old, next, index) {
    const handle = old[index];
    if (!handle) return -1;
    let total=0, ordinal=0;
    for (let i=0;i<old.length;i++) if (old[i].Compare(handle)) {if(i<index)ordinal++;total++;}
    const matches=[];
    for (let i=0;i<next.length;i++) if(next[i].Compare(handle))matches.push(i);
    // Two copies of the same recording are indistinguishable after removal.
    return matches.length===total ? matches[ordinal] : -1;
}
function refreshPlaylist(switched) {
    if(page!=='playlist') return;
    const old=playlist, active=plman.ActivePlaylist;
    switched=switched||active!==playlistSnapshotIndex;
    playlist=activePlaylist(active);
    playlistSnapshotIndex=active;
    const armed=!switched&&(keyboardGrid||selectedTrack>=0);
    const i=armed?retainedPlaylistIndex(old,playlist,trackIndex):-1;
    if(i<0) {
        selectedTrack=-1;keyboardGrid=false;
        trackIndex=switched?0:clamp(trackIndex,0,Math.max(0,playlist.length-1));
        if(switched)pageScroll=0;
    }else{
        selectedTrack=selectedTrack===trackIndex?i:retainedPlaylistIndex(old,playlist,selectedTrack);
        trackIndex=i;
        if(viewport.h>0){
            const top=i*34;
            pageScroll=clamp(pageScroll,Math.max(0,top+34-viewport.h),top);
        }
    }
    // Likewise a mouse-up from before the edit must not act on a new row.
    pressed=null;window.Repaint();
}
function abandonPlaylistReturn() {
    // Native list callbacks do not carry a stable ID or a reorder mapping.
    // While away, even switching out and back to the same index is ambiguous.
    if(page==='playing'&&returnPosition?.route==='playlist')returnPosition=null;
}
function on_playlist_switch() { abandonPlaylistReturn();refreshPlaylist(true); }
function on_playlists_changed() { abandonPlaylistReturn();refreshPlaylist(true); }
function on_playlist_items_added() { refreshPlaylist(false); }
function on_playlist_items_removed() { refreshPlaylist(false); }
function on_playlist_items_reordered() { refreshPlaylist(false); }
function on_playback_edited() { invalidateInfoText(); }
function on_playback_dynamic_info() { infoFormatLayout=null;if(inspector)window.Repaint(); }
function on_playback_dynamic_info_track() { invalidateInfoText(); }
function on_metadb_changed() { invalidateInfoText(); libraryChanged(); if (page === 'playlist') on_playlist_items_added(); }
function libraryChanged() {
    if (libraryTimer) window.ClearTimeout(libraryTimer);
    libraryTimer = window.SetTimeout(() => { libraryTimer = 0; rebuildLibrary(); }, 350);
}
function on_library_items_added() { libraryChanged(); }
function on_library_items_removed() { libraryChanged(); }
function on_library_items_changed() { invalidateInfoText();libraryChanged(); }
function on_script_unload() {
    fx.clear();
    stopQueueWatch();
    if (pageTimer) window.ClearTimeout(pageTimer);
    if (artTimer) window.ClearTimeout(artTimer);
    if (libraryTimer) window.ClearTimeout(libraryTimer);
}
rebuildLibrary();
console.log('Collection loaded with ' + library.length + ' albums');
