// Free Exercise DB embutido (offline) e wger como complemento online.
import { matches, normalize } from './calc.js';
import { db } from './db.js';

export const GROUPS = [['peito', 'Peito'], ['costas', 'Costas'], ['ombros', 'Ombros'], ['biceps', 'Bíceps'],
  ['triceps', 'Tríceps'], ['pernas', 'Pernas'], ['abdomen', 'Abdômen'], ['cardio', 'Cardio']];

let base;
export const loadBase = async () => (base ??= await (await fetch('data/exercises.json')).json());

export async function searchLocal(q, group) {
  const used = await db.exercises.orderBy('usedAt').reverse().toArray();
  const seen = new Set(used.map((e) => e.id));
  const nq = normalize(q).trim();
  const rank = (e) => (e.usedAt ? 0 : 4) + (nq && normalize(e.name).startsWith(nq) ? 0 : 2) + (e.pt || e.custom ? 0 : 1);
  return [...used, ...(await loadBase()).filter((e) => !seen.has(e.id))]
    .filter((e) => (!group || e.group === group) && matches(q, `${e.name} ${e.alt ?? ''} ${e.muscle ?? ''} ${e.equipment ?? ''}`))
    .map((e, i) => [rank(e), i, e]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]).slice(0, 40);
}

const WGER_GROUP = { 8: 'biceps', 9: 'pernas', 10: 'abdomen', 11: 'peito', 12: 'costas', 13: 'ombros', 14: 'pernas', 15: 'cardio' };
const PT = 7; const EN = 2;
export function fromWger(x) {
  const t = x.translations?.find((l) => l.language === PT) ?? x.translations?.find((l) => l.language === EN);
  if (!t?.name) return null;
  const triceps = x.muscles?.some((m) => /triceps/i.test(m.name));
  const group = triceps && x.category?.id === 8 ? 'triceps' : WGER_GROUP[x.category?.id];
  return { id: `wger:${x.id}`, name: t.name, group, muscle: GROUPS.find(([k]) => k === group)?.[1] ?? '', equipment: 'wger' };
}
export async function searchWger(q, signal) {
  const u = new URLSearchParams({ format: 'json', limit: 15, name__search: q, language__code: 'pt,en' });
  const res = await fetch(`https://wger.de/api/v2/exerciseinfo/?${u}`, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()).results ?? []).map(fromWger).filter(Boolean);
}
export const rememberExercise = (e) => db.exercises.put({ ...e, usedAt: Date.now() });
