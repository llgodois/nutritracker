// Leitor de texto em fotos (modelos PP-OCRv6): acha os trechos de texto e lê cada um. Roda dentro do ocr-worker.js.
// Imagens são { data: RGBA, w, h }. Sem canvas, para funcionar em worker e nos testes em Node.

/** Cor em (x, y) com interpolação, gravada em BGR normalizado de -1 a 1, como os modelos esperam. */
function sample(img, x, y, out, at, plane) {
  const { data, w, h } = img;
  const cx = Math.min(Math.max(x, 0), w - 1); const cy = Math.min(Math.max(y, 0), h - 1);
  const x0 = Math.floor(cx); const y0 = Math.floor(cy); const x1 = Math.min(x0 + 1, w - 1); const y1 = Math.min(y0 + 1, h - 1);
  const fx = cx - x0; const fy = cy - y0;
  const a = (y0 * w + x0) * 4; const b = (y0 * w + x1) * 4; const c = (y1 * w + x0) * 4; const d = (y1 * w + x1) * 4;
  for (let k = 0; k < 3; k++) {
    const v = (data[a + k] * (1 - fx) + data[b + k] * fx) * (1 - fy) + (data[c + k] * (1 - fx) + data[d + k] * fx) * fy;
    out[(2 - k) * plane + at] = v / 127.5 - 1;
  }
}

export function rotate90({ data, w, h }) {
  const src = new Uint32Array(data.buffer, data.byteOffset, w * h); const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + (h - 1 - y)] = src[y * w + x];
  return { data: new Uint8ClampedArray(out.buffer), w: h, h: w };
}

/** Menor retângulo (girado) em volta dos pontos: { cx, cy, w, h, ux, uy }, com (ux, uy) na direção da largura. */
function minRect(points) {
  const p = points.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const hull = [];
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  for (const list of [p, [...p].reverse()]) {
    const part = [];
    for (const q of list) { while (part.length > 1 && turn(part.at(-2), part.at(-1), q) <= 0) part.pop(); part.push(q); }
    part.pop(); hull.push(...part);
  }
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]; const b = hull[(i + 1) % hull.length]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    const ux = (b[0] - a[0]) / len; const uy = (b[1] - a[1]) / len; let s0 = Infinity; let s1 = -Infinity; let t0 = Infinity; let t1 = -Infinity;
    for (const [x, y] of hull) { const s = x * ux + y * uy; const t = y * ux - x * uy; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const w = s1 - s0; const h = t1 - t0;
    if (!best || w * h < best.w * best.h) { const s = (s0 + s1) / 2; const t = (t0 + t1) / 2; best = { cx: s * ux - t * uy, cy: s * uy + t * ux, w, h, ux, uy }; }
  }
  return best;
}

/** Cantos do retângulo a partir do superior esquerdo, no sentido horário. */
function corners(r) {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [r.cx + (i * r.w * r.ux - j * r.h * r.uy) / 2, r.cy + (i * r.w * r.uy + j * r.h * r.ux) / 2]);
  const byX = [...c].sort((a, b) => a[0] - b[0]);
  const [tl, bl] = byX.slice(0, 2).sort((a, b) => a[1] - b[1]); const [tr, br] = byX.slice(2).sort((a, b) => a[1] - b[1]);
  return [tl, tr, br, bl];
}

async function detect(ort, session, img) {
  const k = Math.min(1280 / Math.max(img.w, img.h), Math.max(1, 736 / Math.min(img.w, img.h)));
  const W = Math.max(32, Math.round((img.w * k) / 32) * 32); const H = Math.max(32, Math.round((img.h * k) / 32) * 32);
  const input = new Float32Array(3 * W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sample(img, ((x + 0.5) * img.w) / W - 0.5, ((y + 0.5) * img.h) / H - 0.5, input, y * W + x, W * H);
  const res = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, H, W]) });
  const prob = res[session.outputNames[0]].data;
  const on = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (prob[y * W + x] > 0.3) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (x + i < W && y + j < H) on[(y + j) * W + x + i] = 1;
  const boxes = []; const queue = new Int32Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (on[s] !== 1) continue;
    let top = 0; let sum = 0; const edge = [];
    queue[top++] = s; on[s] = 2;
    for (let n = 0; n < top; n++) {
      const q = queue[n]; const x = q % W; const y = (q - x) / W; let border = false; sum += prob[q];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H || !on[ny * W + nx]) { border = true; continue; }
        if (on[ny * W + nx] === 1) { on[ny * W + nx] = 2; queue[top++] = ny * W + nx; }
      }
      if (border) edge.push([x, y]);
    }
    if (top < 9 || sum / top < 0.5) continue;
    const r = minRect(edge);
    if (!r || Math.min(r.w, r.h) < 3) continue;
    const grow = (2 * 1.6 * r.w * r.h) / (2 * (r.w + r.h)); // o modelo marca só o miolo do texto
    boxes.push(corners({ ...r, w: r.w + grow, h: r.h + grow }).map(([x, y]) => [(x * img.w) / W, (y * img.h) / H]));
  }
  return boxes;
}

const side = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const isTall = ([tl, tr, , bl]) => side(tl, bl) > side(tl, tr) * 1.5;

async function recognize(ort, session, chars, img, box) {
  const [tl, tr, br, bl] = isTall(box) ? [box[1], box[2], box[3], box[0]] : box; // texto em pé é lido girado
  const H = 48; const W = Math.min(1600, Math.max(48, Math.round((H * side(tl, tr)) / Math.max(1, side(tl, bl)))));
  const width = Math.max(W, 160); const input = new Float32Array(3 * H * width); // sobra à direita fica em zero
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W; const v = (y + 0.5) / H;
    sample(img, tl[0] + (tr[0] - tl[0]) * u + (bl[0] - tl[0]) * v, tl[1] + (tr[1] - tl[1]) * u + (bl[1] - tl[1]) * v, input, y * width + x, H * width);
  }
  const res = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, H, width]) });
  const { data, dims } = res[session.outputNames[0]]; const n = dims[2];
  let text = ''; let last = 0; let sure = 0; let count = 0;
  for (let t = 0; t < dims[1]; t++) {
    let k = 0;
    for (let i = 1; i < n; i++) if (data[t * n + i] > data[t * n + k]) k = i;
    if (k && k !== last) { text += chars[k]; sure += data[t * n + k]; count++; }
    last = k;
  }
  return { text, score: count ? sure / count : 0 };
}

/** Devolve [[quatro cantos, texto]] e se a maior parte do texto está em pé (foto deitada). */
export async function readText({ ort, det, rec, chars }, img, onProgress = () => {}) {
  const boxes = (await detect(ort, det, img)).slice(0, 200);
  const sideways = boxes.filter(isTall).length > boxes.length * 0.5;
  if (sideways) return { boxes: [], sideways };
  const out = [];
  for (const [i, box] of boxes.entries()) {
    const { text, score } = await recognize(ort, rec, chars, img, box);
    if (score > 0.5 && text.trim()) out.push([box, text]);
    onProgress((i + 1) / boxes.length);
  }
  return { boxes: out, sideways };
}
