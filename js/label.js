// Leitura da tabela nutricional de uma embalagem: junta os trechos em linhas e interpreta os valores. Sem DOM, para dar para testar.
import { normalize } from './calc.js';

/**
 * Junta os trechos lidos em linhas de texto. boxes: [[quatro cantos [x, y] a partir do superior esquerdo], texto].
 * Cada trecho continua a linha cuja ponta direita aponta para ele, o que acompanha embalagem curva ou foto inclinada.
 */
export function toLines(boxes) {
  const items = boxes.map(([[a, b, c, d], text]) => {
    const left = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2]; const right = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
    const tall = Math.hypot(d[0] - a[0], d[1] - a[1]); const wide = Math.hypot(right[0] - left[0], right[1] - left[1]);
    return { text, left, right, tall, slope: wide > tall * 3 ? (right[1] - left[1]) / (right[0] - left[0] || 1) : null };
  }).sort((p, q) => p.left[0] - q.left[0]);
  const lines = [];
  for (const it of items) {
    let best = null; let bestGap = Infinity;
    for (const line of lines) {
      const end = line.at(-1); const dx = it.left[0] - end.right[0];
      if (dx < -it.tall) continue;
      const known = [end.slope ?? line.slope, it.slope].filter((v) => v !== null && v !== undefined);
      const slope = known.length === 2 ? (known[0] + known[1]) / 2 : (known[0] ?? 0) * 0.5;
      const gap = Math.abs(it.left[1] - end.right[1] - slope * dx) / Math.max(it.tall, end.tall);
      if (gap < 0.6 && gap < bestGap) { best = line; bestGap = gap; }
    }
    if (best) { best.push(it); best.slope = it.slope ?? best.slope; } else lines.push(Object.assign([it], { slope: it.slope }));
  }
  return lines.sort((p, q) => p[0].left[1] - q[0].left[1]).map((l) => l.map((t) => t.text).join('  ')).join('\n');
}

/** Letras de diferença entre duas palavras (Levenshtein). */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
// Rótulos nacionais e do Mercosul. A tolerância cobre letras trocadas na leitura ("poteinas", "cartboidratos").
const WORDS = [
  ['calories', ['energetico', 'energia']], ['sugar', ['acucares', 'azucares', 'adicionados']], ['carbs', ['carboidratos', 'carbohidratos']],
  ['protein', ['proteinas']], ['saturated', ['saturadas', 'monoinsaturadas', 'poliinsaturadas']], ['total', ['totais', 'totales']], ['trans', ['trans']],
  ['fiber', ['fibras', 'fibra']], ['sodium', ['sodio']], ['fatWord', ['gorduras', 'grasas']],
  ['other', ['colesterol', 'calcio', 'ferro', 'zinco', 'vitamina', 'fosforo', 'percentual', 'valores', 'diarios', 'ingredientes', 'quantidade', 'porcao', 'porcoes']],
];
function wordKey(w) {
  let best = null; let least = Infinity;
  for (const [key, list] of WORDS) for (const ref of list) {
    const d = distance(w, ref);
    if (d <= Math.floor(ref.length / 3.4) && d < least) { best = key; least = d; }
  }
  return best;
}

const num = (s) => Number(s.replace(',', '.'));
const numbers = (s) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map(num);
export const energy = (v) => 4 * v.carbs + 9 * v.fat + 4 * v.protein;
/** As calorias batem com os macros? Fibras e polióis rendem menos, por isso a folga. */
export const adds = (v) => {
  const e = energy(v); const d = (x) => Math.abs(x - v.calories);
  return d(e) <= Math.max(10, v.calories * 0.1) || d(e - 2 * (v.fiber ?? 0)) <= Math.max(10, v.calories * 0.1);
};

/**
 * Lê os dois formatos de rótulo brasileiros: o atual (colunas 100 g e porção) e o antigo (só por porção).
 * Devolve os valores como estão no rótulo, para base gramas (100 ou a porção; null se não achou a porção),
 * com null no que não leu. ok = true quando a conta das calorias fecha e as duas colunas concordam.
 */
export function parseLabel(raw) {
  const text = normalize(raw).replace(/[|[\]{}_—–!]/g, ' ').replace(/(\d)\s*[,.]\s+(?=\d)/g, '$1,').replace(/\bo(?=[,.]\d|\s*(g|mg|%))/g, '0');
  let per100 = /\b100\s*(g|m[l1i])\b|por\s*100/.test(text);
  const part = text.match(/por[cs]\w*\W{0,3}(?:de\s*)?(\d+(?:[.,]\d+)?)\s*(?:g|m[l1i])\b/) ?? text.match(/por[cs]\w{2,3}\W{0,3}(?:de\s*)?(\d+)\s*\(/);
  const portion = part ? num(part[1]) : null;
  const marks = []; let fatAt = -99; let sugarAt = -99;
  for (const m of text.matchAll(/[a-z]{4,}/g)) {
    let key = wordKey(m[0]);
    if (key === 'fatWord') { fatAt = m.index; continue; }
    if (key === 'sugar') sugarAt = m.index;
    if (key === 'total') { if (m.index - sugarAt < 24 && sugarAt > fatAt) continue; if (m.index - fatAt > 24) continue; key = 'fat'; }
    if (key) marks.push({ key, at: m.index, end: m.index + m[0].length });
  }
  const clean = (seg) => seg.replace(/\b100\s*(g|m[l1i])\b\**\s*\d+\s*(g|m[l1i])?\b/g, ' ').replace(/\(\W{0,2}(k?ca?l?|m?[g69ao]|mng)\W{0,2}\)/g, ' ').replace(/\d+(?:[.,]\d+)?\s*%(\s*vd)?/g, ' ');
  const got = {};
  marks.forEach((m, i) => {
    if (got[m.key]) return;
    let seg = text.slice(m.end, Math.min(marks.slice(i + 1).find((n) => n.key !== m.key || text.slice(m.end, n.at).includes('\n'))?.at ?? Infinity, m.end + 90));
    const line = seg.indexOf('\n');
    if (line >= 0 && numbers(clean(seg.slice(0, line))).length) seg = seg.slice(0, line);
    if (m.key === 'calories') {
      const kcal = [...seg.matchAll(/(\d+(?:[.,]\d+)?)\s*k\s*c/g)].map((x) => num(x[1]));
      if (kcal.length) { got.calories = kcal; return; }
    }
    const list = numbers(clean(seg));
    if (list.length) got[m.key] = list;
  });
  if (!got.fat) {
    // A ordem do rótulo é fixa por norma: a linha entre proteínas e gorduras saturadas é a de gorduras totais.
    const p = marks.find((m) => m.key === 'protein'); const s = marks.find((m) => m.key === 'saturated' && p && m.at > p.at);
    const between = p && s ? text.slice(p.end, s.at).split('\n').slice(1).filter((l) => /^\s*[a-z]/.test(l) && numbers(clean(l)).length) : [];
    if (between.length === 1) got.fat = numbers(clean(between[0]));
  }
  if (!per100 && portion) {
    // Título "100 g" ilegível: se a segunda coluna é sempre porção/100 da primeira, a primeira é a de 100 g.
    const pairs = Object.values(got).filter(([a, b]) => a >= 1 && b > 0);
    if (pairs.filter(([a, b]) => Math.abs(b - (a * portion) / 100) <= Math.max(0.5, b * 0.05)).length >= Math.max(3, pairs.length * 0.6)) per100 = true;
  }
  const out = {};
  for (const k of ['calories', 'carbs', 'fat', 'protein', 'fiber', 'sodium']) out[k] = got[k]?.[0] ?? null;
  let agree = true;
  if (per100 && portion && portion !== 100) for (const k of Object.keys(out)) {
    const [a, b] = got[k] ?? [];
    if (!(a > 0 && b > 0) || a === b) continue;
    const want = (b * 100) / portion; const slack = Math.max((k === 'calories' || k === 'sodium' ? 1 : 0.1) * (100 / portion), want * 0.12);
    if (Math.abs(a - want) <= slack) continue;
    if (k !== 'calories' && Math.abs(a / 10 - want) <= slack) out[k] = a / 10; // vírgula perdida: "46" no lugar de "4,6"
    else agree = false;
  }
  const base = per100 ? 100 : portion;
  for (const k of ['carbs', 'fat', 'protein', 'fiber']) if (out[k] > (base ?? 1000)) out[k] = null;
  const core = ['calories', 'carbs', 'fat', 'protein'].filter((k) => out[k] !== null);
  const possible = base && out.calories <= 9.2 * base && out.carbs + out.fat + out.protein <= base * 1.05;
  return { ...out, base, found: core.length, ok: core.length === 4 && out.calories > 0 && Boolean(possible) && agree && adds(out) };
}
