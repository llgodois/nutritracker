// TACO (embutida), Open Food Facts (principal online) e USDA FoodData Central (reserva). Valores sempre por 100 g.
import { round1, matches, searchTaco, searchSimilar, indexProducts, searchProducts } from './calc.js';
import { db } from './db.js';

const OFF = 'https://world.openfoodfacts.org';
const FIELDS = 'code,product_name,product_name_pt,brands,nutriments';
const val = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };

export function fromOFF(p) {
  const n = p?.nutriments ?? {};
  const name = (p?.product_name_pt || p?.product_name || '').trim();
  const kcal = n['energy-kcal_100g'] ?? (n['energy_100g'] !== undefined ? n['energy_100g'] / 4.184 : undefined);
  if (!name || kcal === undefined || !p.code) return null;
  const total = 4 * val(n.carbohydrates_100g) + 9 * val(n.fat_100g) + 4 * val(n.proteins_100g);
  return {
    key: `off:${p.code}`, barcode: String(p.code), name, suspect: Math.abs(total - val(kcal)) > Math.max(40, val(kcal) * 0.25),
    brand: (Array.isArray(p.brands) ? p.brands.join(', ') : p.brands ?? '').trim(),
    calories: Math.round(val(kcal)), carbs: round1(val(n.carbohydrates_100g)), fat: round1(val(n.fat_100g)),
    protein: round1(val(n.proteins_100g)), fiber: n.fiber_100g === undefined ? null : round1(val(n.fiber_100g)),
    sodium: n.sodium_100g === undefined ? null : Math.round(val(n.sodium_100g) * 1000), // a API usa gramas
    source: 'Open Food Facts',
  };
}

export function fromUSDA(f) {
  const get = (...ids) => f.foodNutrients?.find((x) => ids.includes(x.nutrientId) && x.value !== undefined)?.value;
  const kcal = get(1008) ?? get(2047, 2048);
  if (kcal === undefined) return null;
  return {
    key: `usda:${f.fdcId}`, name: f.description, brand: f.brandOwner ?? '',
    calories: Math.round(val(kcal)), carbs: round1(val(get(1005))), fat: round1(val(get(1004))),
    protein: round1(val(get(1003))), fiber: get(1079) === undefined ? null : round1(val(get(1079))),
    sodium: get(1093) === undefined ? null : Math.round(val(get(1093))),
    source: 'USDA',
  };
}

async function getJSON(url, signal) {
  const res = await fetch(url, { signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(12000)].filter(Boolean)) : signal });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

const wait = (ms, signal) => new Promise((ok, no) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true });
});
/** O Open Food Facts responde 503 quando está sobrecarregado; quase sempre a tentativa seguinte passa. */
async function getWithRetry(url, signal) {
  for (const pause of [1000, 2500]) {
    try { return await getJSON(url, signal); } catch (e) {
      if (!(e.status >= 500)) throw e;
      await wait(pause, signal);
    }
  }
  return getJSON(url, signal);
}

const memory = new Map();
const searchOFF = async (q, signal) => {
  const u = new URLSearchParams({
    search_terms: q, search_simple: 1, action: 'process', json: 1, page_size: 24,
    tagtype_0: 'countries', tag_contains_0: 'contains', tag_0: 'brazil', fields: FIELDS,
  });
  return ((await getWithRetry(`${OFF}/cgi/search.pl?${u}`, signal)).products ?? []).map(fromOFF).filter(Boolean);
};
const searchUSDA = async (q, signal) => {
  const u = new URLSearchParams({ query: q, api_key: 'DEMO_KEY', pageSize: 20 });
  return ((await getJSON(`https://api.nal.usda.gov/fdc/v1/foods/search?${u}`, signal)).foods ?? []).map(fromUSDA).filter(Boolean);
};

/** Devolve { foods, failed }: failed indica que alguma fonte não respondeu (offline, limite de uso). */
export async function searchFoods(q, signal) {
  const key = q.trim().toLowerCase();
  if (memory.has(key)) return { foods: memory.get(key), failed: false };
  let failed = false;
  for (const source of [searchOFF, searchUSDA]) {
    try {
      const foods = await source(key, signal);
      if (foods.length) { if (!failed) memory.set(key, foods); return { foods, failed: false }; }
    } catch (e) {
      if (signal?.aborted) throw e;
      failed = true;
    }
  }
  return { foods: [], failed };
}

export async function findBarcode(code) {
  const saved = await db.foods.where('barcode').equals(code).first();
  if (saved) return saved;
  const base = await loadProducts().catch(() => null);
  const known = base?.byCode.get(code) ?? base?.byCode.get(base.same[code]);
  if (known) return { ...known, barcode: code };
  try {
    const data = await getWithRetry(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
    const food = data.product && fromOFF({ code, ...data.product });
    return food ? { ...food, barcode: code } : null;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

let tables;
/** Tabelas embutidas de comida brasileira, disponíveis offline. A ordem desempata a busca: lanches prontos, TACO (análise própria), IBGE. */
const loadTables = () => (tables ??= Promise.all([['data/lanches.json'], ['data/taco.json', 'TACO, 4ª edição (NEPA/Unicamp)'], ['data/pof.json', 'IBGE, POF 2008-2009']].map(async ([file, source]) =>
  (await (await fetch(file)).json()).map((f) => ({ brand: '', source, ...f })))).then((t) => t.flat()).catch((e) => { tables = null; throw e; }));
/** { foods, similar }: similar = true quando só achou alimentos parecidos. */
export async function tableFoods(q) {
  const all = await loadTables(); const foods = searchTaco(all, q);
  return foods.length ? { foods, similar: false } : { foods: searchSimilar(all, q), similar: true };
}

let products;
/** Produtos do Brasil no Open Food Facts, embutidos no app: funcionam offline e sem depender do servidor deles. */
const loadProducts = () => (products ??= (async () => {
  const { foods, same } = await (await fetch('data/produtos.json')).json();
  const list = foods.map(([code, name, brand, calories, carbs, fat, protein, fiber, sodium, portion]) => ({
    key: `off:${code}`, barcode: code, name, brand, calories, carbs, fat, protein, fiber: fiber ?? null, sodium: sodium ?? null,
    source: 'Open Food Facts', ...(portion && { measures: [['porção', portion]] }),
  }));
  return { index: indexProducts(list), byCode: new Map(list.map((f) => [f.barcode, f])), same };
})().catch((e) => { products = null; throw e; }));
export const productFoods = async (q) => searchProducts((await loadProducts()).index, q);

// O que se quer dizer quando o nome vem sem detalhe.
const COMMON = { arroz: 'arroz, tipo 1, cozido', 'feijão': 'feijão, carioca, cozido', feijao: 'feijão, carioca, cozido', frango: 'frango, peito, sem pele, grelhado', 'óleo': 'óleo de soja', oleo: 'óleo de soja', linguiça: 'lingüiça, porco, grelhada' };
/** Melhor alimento para um ingrediente digitado: nome igual ao da tabela ou o primeiro da busca. Só os contados em gramas. */
export async function matchIngredient(name) {
  const all = (await loadTables()).filter((f) => !/^(rede|lanche):/.test(f.key)); const wanted = name.trim().toLowerCase();
  const common = COMMON[wanted.replace(/ (branco|carioca|cozido)$/, '')] ?? wanted;
  return all.find((f) => f.name.toLowerCase() === common) ?? searchTaco(all, name)[0] ?? null;
}

/** Alimento salvo no aparelho. Os das tabelas embutidas são completados com a versão atual (sódio, medidas caseiras). */
export async function savedFood(key) {
  const row = await db.foods.get(key);
  if (!/^(taco|pof|lanche|rede):/.test(key)) return row;
  const base = (await loadTables()).find((f) => f.key === key);
  return base ? { ...base, favorite: row?.favorite ?? false } : row;
}

export async function localFoods(q = '') {
  const all = await db.foods.orderBy('usedAt').reverse().toArray();
  const hit = q ? all.filter((f) => matches(q, `${f.name} ${f.brand ?? ''}`)) : all;
  return hit.sort((a, b) => Number(b.favorite) - Number(a.favorite));
}
