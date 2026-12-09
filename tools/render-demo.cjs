'use strict';
// A deliberately small recorder for the drawing primitives used by this one panel.
// It neither loads an audio library nor invokes foobar2000. Write SVG to stdout.
const assert = require('node:assert/strict');
const {create} = require('../tests/host.cjs');
if (process.env.SKIN_ROOT) throw Error('This demo uses only the bundled public skin.');
async function main() {
  const W = 850, H = 510;
  const stdoutLog = console.log;
  let host;
  try { console.log = console.error; host = create(W, H); }
  finally { console.log = stdoutLog; }
  host.q('openAlbum(visible[0]); pageEntered = 0');
  host.paint();
  host.tap(39); // Album: Right selects the first track of the next real disc.
  assert.equal(host.q('discCode(album.tracks[trackIndex])'), '3');
  assert.equal(host.state.plays + host.state.writes, 0);

  const shapes = [], defs = [];
  const esc = v => String(v).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'
  })[c]);
  const num = n => {
    assert.ok(Number.isFinite(n));
    return Math.round(n * 100) / 100;
  };
  const rgb = c => '#' + ((c >>> 0) & 0xffffff).toString(16).padStart(6,'0');
  const alpha = c => num((c >>> 24) / 255);
  const rect = (x, y, w, h) => `x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}"`;

  // The test host has no event loop for panel timers. Return a confirmed missing
  // cover and let the skin's own artwork queue drain before recording this frame.
  host.c.utils.GetAlbumArtAsyncV2 = async () => ({image: null});
  for (let i = 0; i < 16 && host.q('pending.size'); i++) {
    host.q('loadArt()');
    await new Promise(resolve => setImmediate(resolve));
  }
  Object.assign(host.c.gr, {
    FillSolidRect(x,y,w,h,c) {
      if (w > 0 && h > 0) shapes.push(`<rect ${rect(x,y,w,h)} fill="${rgb(c)}" opacity="${alpha(c)}"/>`);
    },
    DrawRect(x,y,w,h,line,c) {
      if (w > 0 && h > 0) shapes.push(`<rect ${rect(x,y,w,h)} fill="none" stroke="${rgb(c)}" stroke-width="${num(line)}" opacity="${alpha(c)}"/>`);
    },
    FillPolygon(c,_mode,p) {
      shapes.push(`<polygon points="${Array.from(p,num).join(' ')}" fill="${rgb(c)}" opacity="${alpha(c)}"/>`);
    },
    GdiDrawText(value,font,c,x,y,w,h,flags) {
      if (!value || w <= 0 || h <= 0) return;
      const id = 't' + defs.length, align = flags & 3;
      defs.push(`<clipPath id="${id}"><rect ${rect(x,y,w,h)}/></clipPath>`);
      const xText = align === 1 ? x+w/2 : align === 2 ? x+w : x;
      const anchor = align === 1 ? 'middle' : align === 2 ? 'end' : 'start';
      shapes.push(`<text clip-path="url(#${id})" x="${num(xText)}" y="${num(y+h/2+font.size*.35)}" text-anchor="${anchor}" font-family="${esc(font.name)}, sans-serif" font-size="${num(font.size)}" font-weight="${font.bold ? 700 : 400}" fill="${rgb(c)}" opacity="${alpha(c)}">${esc(value)}</text>`);
    },
    DrawImage() { throw Error('The declared fixture contains no album artwork.'); }
  });
  host.paint();
  assert.ok(shapes.length > 10);
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="title desc">`,
    '<title id="title">Collection album view: synthetic rendering</title>',
    '<desc id="desc">Drawing calls from the public browser panel after moving from disc 1 to disc 3 in a fictional library. No native window, artwork or player controls are represented.</desc>',
    '<defs>', ...defs, '</defs>', ...shapes, '</svg>'
  ];
  process.stdout.write(out.join('\n')+'\n');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
