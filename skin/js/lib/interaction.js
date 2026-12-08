// Shared reversible state transitions. Scheduling stops when all visible values settle.
function motion(repaint) {
    const values = new Map();
    let timer = 0, moving = false;
    function value(id, goal, duration = 115) {
        const now = Date.now();
        let state = values.get(id);
        if (!state) { state = { from:0, goal:0, start:now, seen:now }; values.set(id,state); }
        const progress = clamp((now-state.start)/duration,0,1);
        let level = state.from + (state.goal-state.from)*(1-Math.pow(1-progress,3));
        if (goal !== state.goal) { state.from=level; state.goal=goal; state.start=now; }
        state.seen=now;
        if (Math.abs(level-goal)>0.004) moving=true;
        else level=goal;
        return level;
    }
    return {
        begin() { moving=false; },
        value,
        end() {
            const now=Date.now();
            for (const [id,state] of values) if (now-state.seen>500) values.delete(id);
            if (moving && !timer) timer=window.SetTimeout(() => { timer=0; repaint(); }, 25);
        },
        clear() { if(timer) window.ClearTimeout(timer); timer=0; values.clear(); }
    };
}
function tint(color, strength) {
    return (((Math.round(clamp(strength,0,1)*255))<<24)|(color&0xffffff))>>>0;
}
function stateFill(gr,r,color,strength) {
    if (strength>0.004 && r.w>0 && r.h>0) gr.FillSolidRect(r.x,r.y,r.w,r.h,tint(color,strength));
}
function playGlyph(gr,x,y,size,color) {
    gr.FillPolygon(color,0,[x,y,x,y+size,x+size*0.8,y+size/2]);
}
