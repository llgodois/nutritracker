// Lê o rótulo fora da tela principal, para o app não travar.
import * as ort from '../vendor/ocr/ort.wasm.min.mjs';
import { readText, rotate90 } from './ocr.js';
import { toLines, parseLabel } from './label.js';

const base = new URL('../vendor/ocr/', import.meta.url).href;
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = base;
let kit;
async function load() {
  const get = async (f) => { const r = await fetch(base + f); if (!r.ok) throw new Error(f); return r; };
  const open = async (f) => ort.InferenceSession.create(new Uint8Array(await (await get(f)).arrayBuffer()), { executionProviders: ['wasm'] });
  const [det, rec, chars] = await Promise.all([open('det.onnx'), open('rec.onnx'), get('chars.json').then((r) => r.json())]);
  return { ort, det, rec, chars };
}

self.onmessage = async ({ data: img }) => {
  try {
    kit ??= load();
    let tools;
    try { tools = await kit; } catch { kit = null; self.postMessage({ error: 'load' }); return; }
    self.postMessage({ step: 'reading' });
    const progress = (p) => self.postMessage({ step: 'reading', progress: p });
    let best = null; let current = img;
    // Foto deitada: gira 90° e, se o texto ficar de cabeça para baixo, mais 180°.
    for (let tries = 0; tries < 3; tries++) {
      const { boxes, sideways } = await readText(tools, current, progress);
      const label = parseLabel(toLines(boxes));
      if (!best || label.found > best.found) best = label;
      if (!sideways && (tries === 0 || label.found > 1)) break;
      current = sideways ? rotate90(current) : rotate90(rotate90(current));
    }
    self.postMessage({ label: best });
  } catch (e) { console.error(e); self.postMessage({ error: 'read' }); }
};
