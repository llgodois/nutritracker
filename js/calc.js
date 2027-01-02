// Regras de negócio puras (sem DOM, sem banco): fáceis de testar.
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
export const weekStart = (s) => addDays(s, -((parseDay(s).getDay() + 6) % 7)); // segunda-feira
export const round1 = (n) => Math.round(n * 10) / 10;

/** Aceita "83,4", "83.4" e "1.234,5". Devolve null quando não é um número. */
export function parseNum(v) {
  let s = String(v ?? '').trim();
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const KG_PER_LB = 0.45359237;
export const toUnit = (kg, unit) => (unit === 'lb' ? kg / KG_PER_LB : kg);
export const toKg = (v, unit) => (unit === 'lb' ? v * KG_PER_LB : v);

const known = (v) => typeof v === 'number';
export const portion = (food, grams) => {
  const f = grams / 100;
  return {
    calories: Math.round(food.calories * f),
    carbs: round1(food.carbs * f), fat: round1(food.fat * f), protein: round1(food.protein * f),
    fiber: known(food.fiber) ? round1(food.fiber * f) : null, sodium: known(food.sodium) ? Math.round(food.sodium * f) : null,
  };
};

export const sumMeals = (meals) => meals.reduce((t, m) => ({
  calories: t.calories + m.calories, carbs: t.carbs + m.carbs, fat: t.fat + m.fat, protein: t.protein + m.protein,
  fiber: t.fiber + (m.fiber ?? 0), sodium: t.sodium + (m.sodium ?? 0),
}), { calories: 0, carbs: 0, fat: 0, protein: 0, fiber: 0, sodium: 0 });

/** Valores de n porções de uma marmita. Fibra e sódio só aparecem se todos os ingredientes tiverem o dado. */
export function recipeServing(recipe, n = 1) {
  const parts = recipe.items.map((i) => portion(i, i.grams));
  const t = sumMeals(parts); const k = n / recipe.portions;
  const raw = recipe.items.reduce((s, i) => s + i.grams, 0);
  return {
    quantity_g: Math.round((recipe.cooked_g || raw) * k), calories: Math.round(t.calories * k),
    carbs: round1(t.carbs * k), fat: round1(t.fat * k), protein: round1(t.protein * k),
    fiber: parts.every((p) => p.fiber !== null) ? round1(t.fiber * k) : null,
    sodium: parts.every((p) => p.sodium !== null) ? Math.round(t.sodium * k) : null,
  };
}

export const ACTIVITY = {
  sedentario: ['Sedentário', 1.2], leve: ['Leve', 1.375], moderado: ['Moderado', 1.55],
  ativo: ['Ativo', 1.725], muito_ativo: ['Muito ativo', 1.9],
};

/** Mifflin-St Jeor x atividade, ajustado pelo objetivo. Macros em 60/25/15, a proporção das metas padrão. */
export function calcGoals({ sex, age, height, activity, objective }, kg) {
  const bmr = 10 * kg + 6.25 * height - 5 * age + (sex === 'M' ? 5 : -161);
  const delta = { perder: -500, ganhar: 300 }[objective] ?? 0;
  const floor = sex === 'M' ? 1500 : 1200;
  const calories = Math.max(floor, Math.round(bmr * ACTIVITY[activity][1] + delta));
  return {
    calories,
    carbs: Math.round((calories * 0.6) / 4), fat: Math.round((calories * 0.25) / 9),
    protein: Math.round((calories * 0.15) / 4), water: Math.round((kg * 35) / 100) * 100,
  };
}

// MET: Compendium of Physical Activities (valores de intensidade geral/moderada).
export const CARDIO = {
  corrida: ['Corrida', 8.3], caminhada: ['Caminhada', 3.5], bike: ['Bike', 7.5], natacao: ['Natação', 5.8],
  eliptico: ['Elíptico', 5], remo: ['Remo', 7], corda: ['Pular corda', 11.8], escada: ['Escada', 9], outro: ['Outro cardio', 5],
};
const TYPE_MET = { musculacao: 3.5, funcional: 4.3, outro: 4 };
export const burned = (type, activity, minutes, kg) =>
  Math.round((type === 'cardio' ? CARDIO[activity][1] : TYPE_MET[type]) * kg * (minutes / 60));

// Aquecimento não conta para volume, recordes nem séries da semana.
export const isWork = (s) => s.kind !== 'aquecimento';
export const volume = (w) => (w.exercises ?? []).reduce(
  (t, e) => t + e.sets.filter(isWork).reduce((s, x) => s + x.reps * x.weight_kg, 0), 0);

/** Ordem cronológica. saved_at desempata treinos feitos no mesmo minuto. */
export const byTime = (a, b) => `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`) || (a.saved_at ?? 0) - (b.saved_at ?? 0);

/** Percorre os treinos em ordem e marca onde cada recorde de carga foi batido. A 1ª vez é só referência. */
export function personalRecords(workouts) {
  const best = new Map();
  const byWorkout = new Map();
  const sorted = [...workouts].sort(byTime);
  for (const w of sorted) {
    const top = new Map();
    for (const e of w.exercises ?? []) for (const s of e.sets.filter(isWork)) {
      if (s.weight_kg > (top.get(e.name)?.weight_kg ?? 0)) top.set(e.name, s);
    }
    for (const [name, s] of top) {
      const prev = best.get(name);
      if (prev && s.weight_kg <= prev.weight_kg) continue;
      best.set(name, { name, weight_kg: s.weight_kg, reps: s.reps, date: w.date });
      if (prev) byWorkout.set(w.id, [...(byWorkout.get(w.id) ?? []), name]);
    }
  }
  return { best, byWorkout };
}

/** 1RM estimado (Epley). Acima de 12 repetições a estimativa deixa de ser confiável. */
export const oneRepMax = ({ reps, weight_kg: kg }) => (kg > 0 && reps >= 1 && reps <= 12 ? (reps === 1 ? kg : kg * (1 + reps / 30)) : 0);
export const best1rm = (sets) => Math.max(0, ...sets.filter(isWork).map(oneRepMax));

/**
 * Progressão: completou todas as repetições planejadas na última vez, sobe a carga; senão, mantém.
 * target são as séries do treino salvo; prev, as séries feitas da última vez.
 */
export function suggestLoad(target, prev, unit = 'kg') {
  const main = (list) => (list ?? []).filter((s) => isWork(s) && s.kind !== 'drop');
  const plan = main(target); const done = main(prev);
  const top = toUnit(Math.max(0, ...done.map((s) => s.weight_kg)), unit);
  if (!plan.length || plan.some((s) => !s.reps) || !done.length || !top) return null;
  const up = done.length >= plan.length && plan.every((s, i) => done[i].reps >= s.reps);
  const step = unit === 'lb' ? (top < 45 ? 2.5 : 5) : top < 20 ? 1 : 2.5;
  return { up, step, load: up ? top + step : top };
}

const GROUP_OF = {
  Peito: 'Peito', Dorsais: 'Costas', 'Meio das costas': 'Costas', Lombar: 'Costas', Trapézio: 'Costas', Costas: 'Costas',
  Ombros: 'Ombros', Pescoço: 'Ombros', Bíceps: 'Bíceps', Antebraços: 'Bíceps', Tríceps: 'Tríceps', Abdômen: 'Abdômen',
  Quadríceps: 'Pernas', 'Posterior de coxa': 'Pernas', Glúteos: 'Pernas', Panturrilhas: 'Pernas', Abdutores: 'Pernas', Adutores: 'Pernas', Pernas: 'Pernas',
};
/** Séries por grupo muscular nesta semana e na média das 4 semanas anteriores. */
export function setsByMuscle(workouts, now = today()) {
  const start = weekStart(now); const from = addDays(start, -28);
  const out = new Map(['Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Pernas', 'Abdômen'].map((g) => [g, { group: g, now: 0, before: 0 }]));
  for (const w of workouts) if (w.date >= from && w.date <= now) for (const e of w.exercises ?? []) {
    const slot = out.get(GROUP_OF[e.muscle]);
    if (slot) slot[w.date >= start ? 'now' : 'before'] += e.sets.filter(isWork).length;
  }
  return [...out.values()].map((g) => ({ ...g, before: round1(g.before / 4) }));
}

/** Anilhas de cada lado, da maior para a menor. rest é o que não dá para montar. */
export function platesPerSide(totalLoad, bar, sizes) {
  let side = Math.max(0, (totalLoad - bar) / 2); const plates = [];
  for (const p of sizes) while (side >= p - 1e-6) { plates.push(p); side -= p; }
  return { plates, rest: Math.round(side * 200) / 100 };
}

/** Séries de cada exercício na última vez em que ele foi feito. */
export function lastSets(workouts) {
  const last = new Map();
  const sorted = [...workouts].sort(byTime);
  for (const w of sorted) for (const e of w.exercises ?? []) last.set(e.name, e.sets);
  return last;
}

/** Próxima letra livre: Treino A, Treino B... */
export function nextTemplateName(names) {
  const used = new Set(names.map((n) => normalize(n).trim()));
  const letter = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((l) => !used.has(`treino ${l.toLowerCase()}`));
  return letter ? `Treino ${letter}` : '';
}

/** Dias seguidos com registro. Hoje ainda vazio não quebra a sequência. */
export function streak(dates, now = today()) {
  const set = new Set(dates);
  let day = set.has(now) ? now : addDays(now, -1);
  let n = 0;
  while (set.has(day)) { n++; day = addDays(day, -1); }
  return n;
}

/** Média dos dias registrados e quantos ficaram a até 10% da meta. */
export function weekSummary(meals, goal, now = today()) {
  const from = addDays(now, -6);
  const days = new Map();
  for (const m of meals) if (m.date >= from && m.date <= now) days.set(m.date, (days.get(m.date) ?? 0) + m.calories);
  const totals = [...days.values()];
  return {
    days: totals.length,
    average: totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) : 0,
    onTarget: totals.filter((c) => Math.abs(c - goal) <= goal * 0.1).length,
  };
}

/** Soma por semana, das mais antigas para a atual, incluindo semanas vazias. */
export function perWeek(workouts, value, weeks = 8, now = today()) {
  const first = addDays(weekStart(now), -7 * (weeks - 1));
  const out = Array.from({ length: weeks }, (_, i) => ({ week: addDays(first, 7 * i), value: 0 }));
  const idx = new Map(out.map((w) => [w.week, w]));
  for (const w of workouts) { const slot = idx.get(weekStart(w.date)); if (slot) slot.value += value(w); }
  return out;
}

export const normalize = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const matches = (query, text) => {
  const t = normalize(text);
  return normalize(query).split(/\s+/).filter(Boolean).every((w) => t.includes(w));
};

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'e', 'a', 'o', 'as', 'os', 'na', 'no', 'em', 'ao', 'para', 'por', 'um', 'uma']);
/** Raiz simples: "moída" acha "moído", "ovos" acha "ovo". */
const stem = (w) => { const s = w.length > 3 ? w.replace(/s$/, '') : w; return s.length > 4 ? s.replace(/[ao]$/, '') : s; };

/** Busca nas tabelas embutidas: todas as palavras precisam aparecer; preparados vêm antes dos crus. */
export function searchTaco(list, query, limit = 30) {
  const words = normalize(query).split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map(stem);
  if (!words.length) return [];
  // IBGE atrás da TACO em caso de empate; cru e em pó atrás do pronto, a não ser que a busca peça.
  const rank = (f, name) => (words.includes(stem(name.split(/[^a-z0-9]+/)[0])) ? 0 : name.startsWith(words[0]) ? 2 : 4) + (f.key?.startsWith('pof:') ? 1 : 0) + (/\bpo\b/.test(name) && !words.includes('po') ? 3 : 0) + (/\bcru[as]?\b/.test(name) && !words.includes('cru') ? 1 : 0);
  return list.map((f, i) => [f, i, normalize(f.name)])
    .filter(([f, , name]) => { const tokens = `${name} ${normalize(f.alt)}`.split(/[^a-z0-9]+/); return words.every((w) => tokens.some((t) => (w.length > 1 ? t.startsWith(w) : t === w))); })
    .sort((a, b) => rank(a[0], a[2]) - rank(b[0], b[2]) || a[1] - b[1]).slice(0, limit).map(([f]) => f);
}
/** Prepara a lista de produtos (milhares) uma vez, para cada tecla da busca ser rápida. */
export const indexProducts = (list) => list.map((f) => { const [name, all] = [f.name, `${f.name} ${f.brand}`].map((t) => ` ${normalize(t).replace(/[^a-z0-9]+/g, ' ')}`); return { f, name, all }; });
/** Busca por nome e marca, em qualquer ordem. Nome que começa com a busca vem antes; empate segue a ordem da lista. */
export function searchProducts(index, query, limit = 30) {
  const words = normalize(query).split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map((w) => ` ${stem(w)}`);
  if (!words.length) return [];
  const rank = (p) => (p.name.startsWith(words[0]) ? 0 : 1) + (words.every((w) => p.name.includes(w)) ? 0 : 1);
  return index.filter((p) => words.every((w) => p.all.includes(w))).map((p, i) => [p.f, rank(p), i])
    .sort((a, b) => a[1] - b[1] || a[2] - b[2]).slice(0, limit).map(([f]) => f);
}
/** Quando nada tem todas as palavras ("pão caseiro"), procura pela palavra principal ("pão"). */
export function searchSimilar(list, query) {
  const words = query.trim().split(/\s+/).filter((w) => w.length > 2 && !STOP.has(normalize(w)));
  for (const w of words.length > 1 ? words : []) { const hit = searchTaco(list, w, 12); if (hit.length) return hit; }
  return [];
}

/** Lê receitas coladas em texto: linha com gramas é ingrediente ("80 g de arroz", "arroz 80g"); outra linha é o nome, com "(3 porções)" opcional. */
export function parseRecipes(text) {
  const out = []; const qty = /(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramas?|ml)(?![a-zà-ú])\.?/i;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s•*–-]+/, '').trim();
    if (!line) continue;
    const m = line.match(qty);
    if (!m) {
      const p = line.match(/\(?\s*(?:rende\s+)?(\d+(?:[.,]\d+)?)\s*(?:por[çc](?:ões|oes|ão|ao)|marmitas?|fatias?)\s*\)?/i);
      out.push({ name: (p ? line.replace(p[0], '') : line).replace(/[:\s]+$/, '').trim().slice(0, 80) || 'Receita', portions: Number(p?.[1].replace(',', '.')) || 1, items: [] });
      continue;
    }
    if (!out.length) out.push({ name: 'Receita', portions: 1, items: [] });
    const name = line.replace(m[0], ' ').replace(/^[\s:,-]*(?:de\s+)?|[\s:,-]+$/gi, '').replace(/\s+/g, ' ');
    const grams = Number(m[1].replace(',', '.'));
    if (name && grams > 0) out.at(-1).items.push({ query: name, grams });
  }
  return out.filter((r) => r.items.length);
}

const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);

/** Peso de tendência: média móvel exponencial, 10% por dia, que considera os dias sem pesagem. */
export function weightTrend(weights) {
  let trend = null; let last = null;
  return weights.map((w) => {
    trend = trend === null ? w.weight_kg : trend + (w.weight_kg - trend) * (1 - 0.9 ** daysBetween(last, w.date));
    last = w.date;
    return { date: w.date, weight_kg: trend };
  });
}

/** Variação de peso em kg por dia (regressão linear). */
export function weightSlope(weights) {
  const xs = weights.map((w) => daysBetween(weights[0].date, w.date)); const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n; const my = weights.reduce((s, w) => s + w.weight_kg, 0) / n;
  const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  return den ? weights.reduce((s, w, i) => s + (xs[i] - mx) * (w.weight_kg - my), 0) / den : 0;
}

export const REVIEW = { days: 28, span: 14, weighIns: 4, logged: 10 };
const FULL_DAY = 800; // dias abaixo disso quase sempre são registros incompletos
/**
 * Gasto diário real, medido pelo que a pessoa comeu e pelo quanto o peso mudou (7.700 kcal por kg).
 * Devolve { missing } enquanto faltam dados, ou { tdee, average, perWeek, goal, change }.
 */
export function reviewGoal({ weights, meals, profile, now = today() }) {
  const from = addDays(now, -REVIEW.days); const inside = (r) => r.date >= from && r.date < now;
  const w = weights.filter(inside); const byDay = new Map();
  for (const m of meals.filter(inside)) byDay.set(m.date, (byDay.get(m.date) ?? 0) + m.calories);
  const full = [...byDay.values()].filter((v) => v >= FULL_DAY);
  const span = w.length ? daysBetween(w[0].date, w.at(-1).date) : 0;
  if (w.length < REVIEW.weighIns || span < REVIEW.span || full.length < REVIEW.logged) return { missing: { weighIns: w.length, span, logged: full.length } };
  const average = full.reduce((s, v) => s + v, 0) / full.length; const slope = weightSlope(w);
  const tdee = average - slope * 7700;
  const result = { tdee: Math.round(tdee / 10) * 10, average: Math.round(average), perWeek: slope * 7 };
  if (tdee < 1000 || tdee > 6000) return { ...result, implausible: true };
  const kg = weightTrend(weights).at(-1).weight_kg; const { objective, targetWeight, sex, height, age } = profile;
  const thin = height && kg / (height / 100) ** 2 < 18.5;
  let delta = { perder: -500, ganhar: 300 }[objective] ?? 0;
  if (objective === 'perder' && (thin || (age && age < 18) || (targetWeight && kg <= targetWeight))) delta = 0;
  if (objective === 'ganhar' && targetWeight && kg >= targetWeight) delta = 0;
  const current = profile.goals.calories; const ideal = Math.max(sex === 'M' ? 1500 : 1200, tdee + delta);
  // Muda aos poucos: no máximo 200 kcal por revisão.
  const goal = Math.round((current + Math.max(-200, Math.min(200, ideal - current))) / 10) * 10;
  return { ...result, goal, change: goal - current };
}

/** Nova meta de calorias: mantém a proteína e distribui a diferença entre carboidrato e gordura. */
export function rescaleGoals(goals, calories) {
  const rest = goals.carbs * 4 + goals.fat * 9;
  const k = rest > 0 ? Math.max(0, rest + calories - goals.calories) / rest : 1;
  return { ...goals, calories, carbs: Math.round(goals.carbs * k), fat: Math.round(goals.fat * k) };
}
