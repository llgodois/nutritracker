export const db = new Dexie('nutritracker');
db.version(1).stores({
  meals: 'id, date', weights: 'date', workouts: 'id, date', water: 'date',
  foods: 'key, usedAt, barcode', exercises: 'id, usedAt',
});
db.version(2).stores({ templates: 'id' });
db.version(3).stores({ recipes: 'id, usedAt', measures: 'date' });
const TABLES = ['meals', 'weights', 'workouts', 'water', 'foods', 'exercises', 'templates', 'recipes', 'measures'];

const DEFAULTS = {
  profile: {
    name: '', age: null, sex: 'M', height: null, activity: 'moderado', objective: 'manter', targetWeight: null,
    goals: { calories: 2408, carbs: 361, fat: 66, protein: 90, water: 1900 },
  },
  settings: { unit: 'kg', theme: 'dark', rest: 90, bar: 20 },
  fasting: { goal: 16, start: null, last: null },
  currentWeight: null,
  goalReview: null, // dia em que a última sugestão de meta foi aceita ou dispensada
  lastExport: null,
  backupSnooze: null,
  draft: null,
  draftTemplate: null,
  draftRecipe: null,
};
const PREFIX = 'nutritracker:';
export function load(key) {
  const base = structuredClone(DEFAULTS[key]);
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + key));
    if (saved === null) return base;
    return base && typeof base === 'object' ? { ...base, ...saved } : saved;
  } catch { return base; }
}
export const save = (key, value) => localStorage.setItem(PREFIX + key, JSON.stringify(value));

export const uuid = () => crypto.randomUUID?.()
  ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));

export async function syncCurrentWeight() {
  const last = await db.weights.orderBy('date').last();
  save('currentWeight', last?.weight_kg ?? null);
}

const MAX_RECENT_FOODS = 50;
export async function rememberFood(food) {
  const old = await db.foods.get(food.key);
  const row = { ...old, ...food, favorite: food.favorite ?? old?.favorite ?? false, usedAt: Date.now() };
  await db.foods.put(row);
  const disposable = await db.foods.orderBy('usedAt').reverse().filter((f) => !f.favorite && !f.custom).primaryKeys();
  await db.foods.bulkDelete(disposable.slice(MAX_RECENT_FOODS));
  return row;
}

export async function addWater(date, ml) {
  await db.transaction('rw', db.water, async () => {
    const row = await db.water.get(date);
    await db.water.put({ date, ml: Math.max(0, (row?.ml ?? 0) + ml) });
  });
}

export async function exportAll() {
  const tables = {};
  for (const t of TABLES) tables[t] = await db.table(t).toArray();
  return {
    app: 'nutritracker', version: 1, exported_at: new Date().toISOString(),
    profile: load('profile'), settings: load('settings'), fasting: load('fasting'), tables,
  };
}

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isStr = (v) => typeof v === 'string' && v.length > 0;
const macros = (r) => ['calories', 'carbs', 'fat', 'protein'].every((k) => isNum(r[k]));
const VALID = {
  meals: (r) => isStr(r.id) && isDate(r.date) && isStr(r.meal) && isStr(r.food_name) && macros(r),
  weights: (r) => isDate(r.date) && isNum(r.weight_kg),
  workouts: (r) => isStr(r.id) && isDate(r.date) && ['musculacao', 'cardio', 'funcional', 'outro'].includes(r.type)
    && Array.isArray(r.exercises) && r.exercises.every((e) => isStr(e?.name) && Array.isArray(e.sets)
      && e.sets.every((s) => isNum(s?.reps) && isNum(s?.weight_kg))),
  templates: (r) => isStr(r.id) && isStr(r.name) && ['musculacao', 'cardio', 'funcional', 'outro'].includes(r.type)
    && Array.isArray(r.exercises) && r.exercises.every((e) => isStr(e?.name) && Array.isArray(e.sets)
      && e.sets.every((s) => (s?.reps === null || isNum(s?.reps)) && isNum(s?.weight_kg))),
  recipes: (r) => isStr(r.id) && isStr(r.name) && isNum(r.portions) && r.portions > 0 && Array.isArray(r.items) && r.items.length > 0
    && r.items.every((i) => isStr(i?.name) && isNum(i.grams) && macros(i)),
  measures: (r) => isDate(r.date) && Object.entries(r).every(([k, v]) => k === 'date' || isNum(v)),
  water: (r) => isDate(r.date) && isNum(r.ml),
  foods: (r) => isStr(r.key) && isStr(r.name) && macros(r),
  exercises: (r) => isStr(r.id) && isStr(r.name),
};

/** Valida tudo antes de tocar no banco: um arquivo ruim nunca apaga os dados atuais. */
export async function importAll(data) {
  if (data?.app !== 'nutritracker' || typeof data.tables !== 'object') throw new Error('Este arquivo não é um backup do NutriTracker.');
  for (const t of TABLES) {
    const rows = data.tables[t] ?? [];
    if (!Array.isArray(rows) || !rows.every((r) => r && VALID[t](r))) throw new Error(`O backup tem registros inválidos em "${t}". Nada foi alterado.`);
  }
  const g = data.profile?.goals;
  if (data.profile && !(g && ['calories', 'carbs', 'fat', 'protein', 'water'].every((k) => isNum(g[k])))) {
    throw new Error('O backup tem metas inválidas. Nada foi alterado.');
  }
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) { await db.table(t).clear(); await db.table(t).bulkPut(data.tables[t] ?? []); }
  });
  for (const k of ['profile', 'settings', 'fasting']) if (data[k]) save(k, data[k]);
  save('draft', null);
  save('draftTemplate', null);
  save('draftRecipe', null);
  if (isDate(data.exported_at?.slice?.(0, 10))) save('lastExport', data.exported_at.slice(0, 10));
  await syncCurrentWeight();
}

export async function clearAll() {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), () => Promise.all(TABLES.map((t) => db.table(t).clear())));
  for (const k of Object.keys(DEFAULTS)) localStorage.removeItem(PREFIX + k);
}
