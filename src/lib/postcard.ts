import { soften } from './keep';

// The picture of the road for 把這段路交給自己保管: the land you see on the home screen, close in
// on the walker, with every word, date and sign left out, softened like evening light.
// Drawn from the live SVG (so it is exactly your road, season and sky) onto a canvas well under
// iOS Safari's canvas size limit.

const OUT_W = 1500, OUT_H = 1200; // 5:4
const VIEW_H = 600; // the land's own height (scenery.ts H)
const VIEW_W = (VIEW_H * OUT_W) / OUT_H;

/** Copy what CSS decides (colours from variables, season classes, opacity) onto each element, so the SVG draws the same on its own. */
function freeze(orig: Element, copy: Element) {
  const a = [orig, ...orig.querySelectorAll('*')], b = [copy, ...copy.querySelectorAll('*')];
  const gone: Element[] = [];
  a.forEach((el, i) => {
    const c = b[i] as SVGElement;
    if (!c?.style) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return void gone.push(c);
    c.style.fill = cs.fill;
    c.style.stroke = cs.stroke;
    c.style.opacity = cs.opacity;
    c.style.fillOpacity = cs.fillOpacity;
    c.style.strokeOpacity = cs.strokeOpacity;
    c.style.animation = 'none';
  });
  gone.forEach(el => el.remove());
}

function prepare(svg: SVGSVGElement, viewBox: string, w: number, h: number): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  freeze(svg, copy);
  copy.querySelectorAll('text, [data-nopic]').forEach(el => el.remove());
  // the hand-drawn filters and patterns live in the shared <defs> elsewhere on the page
  document.querySelectorAll('defs').forEach(d => {
    if (!svg.contains(d)) copy.prepend(d.cloneNode(true));
  });
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('viewBox', viewBox);
  copy.setAttribute('width', String(w));
  copy.setAttribute('height', String(h));
  copy.removeAttribute('style');
  copy.removeAttribute('class');
  return new XMLSerializer().serializeToString(copy);
}

function load(markup: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('picture'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
  });
}

/** The picture as a JPEG file, or null when there's no land on the page to draw. */
export async function makePostcard(): Promise<File | null> {
  const land = document.querySelector<SVGSVGElement>('.landscape .world > svg');
  const walker = land?.querySelector('.walker');
  if (!land || !walker) return null;

  // where the walker stands, in the land's own units; the picture keeps them a little left of centre
  const box = land.getBoundingClientRect(), w = walker.getBoundingClientRect();
  const unit = VIEW_H / box.height;
  const wx = (w.left + w.width / 2 - box.left) * unit;
  const total = land.viewBox.baseVal.width;
  const x0 = Math.max(0, Math.min(total - VIEW_W, wx - VIEW_W * 0.45));

  const canvas = document.createElement('canvas');
  canvas.width = OUT_W;
  canvas.height = OUT_H;
  const c = canvas.getContext('2d');
  if (!c) return null;

  // the sky layers behind the land (they fill the screen, not the road)
  for (const sky of document.querySelectorAll<SVGSVGElement>('.home > svg.back, .home svg.back')) {
    if (land.contains(sky)) continue;
    try {
      c.drawImage(await load(prepare(sky, sky.getAttribute('viewBox') ?? '0 0 1200 600', OUT_W, OUT_H)), 0, 0);
    } catch {
      /* a sky layer that won't draw is left out */
    }
  }
  c.drawImage(await load(prepare(land, `${x0} 0 ${VIEW_W} ${VIEW_H}`, OUT_W, OUT_H)), 0, 0);

  // softer: less colour, then warm evening light and gently darker corners
  const img = c.getImageData(0, 0, OUT_W, OUT_H), d = img.data;
  for (let i = 0; i < d.length; i += 4) [d[i], d[i + 1], d[i + 2]] = soften(d[i], d[i + 1], d[i + 2]);
  c.putImageData(img, 0, 0);
  const warm = c.createLinearGradient(0, 0, 0, OUT_H);
  warm.addColorStop(0, 'rgba(255,196,150,.38)');
  warm.addColorStop(0.45, 'rgba(255,226,180,.12)');
  warm.addColorStop(1, 'rgba(90,70,110,.22)');
  c.globalCompositeOperation = 'soft-light';
  c.fillStyle = warm;
  c.fillRect(0, 0, OUT_W, OUT_H);
  c.globalCompositeOperation = 'source-over';
  const corners = c.createRadialGradient(OUT_W / 2, OUT_H * 0.45, OUT_H * 0.5, OUT_W / 2, OUT_H * 0.45, OUT_W * 0.72);
  corners.addColorStop(0, 'rgba(70,50,40,0)');
  corners.addColorStop(1, 'rgba(70,50,40,.28)');
  c.fillStyle = corners;
  c.fillRect(0, 0, OUT_W, OUT_H);

  const blob = await new Promise<Blob | null>(ok => canvas.toBlob(ok, 'image/jpeg', 0.92));
  return blob ? new File([blob], POSTCARD_NAME, { type: 'image/jpeg' }) : null;
}

export const POSTCARD_NAME = 'MindMap-這段路.jpg';
