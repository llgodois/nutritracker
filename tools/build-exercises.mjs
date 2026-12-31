// Gera data/exercises.json a partir do Free Exercise DB (domínio público).
// Uso: node tools/build-exercises.mjs [exercises.json local]
import { readFile, writeFile } from 'node:fs/promises';

const SRC = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';
const src = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : await (await fetch(SRC)).json();
const names = JSON.parse(await readFile(new URL('./nomes-pt.json', import.meta.url), 'utf8'));

const MUSCLE = {
  abdominals: ['Abdômen', 'abdomen'], abductors: ['Abdutores', 'pernas'], adductors: ['Adutores', 'pernas'],
  biceps: ['Bíceps', 'biceps'], calves: ['Panturrilhas', 'pernas'], chest: ['Peito', 'peito'],
  forearms: ['Antebraços', 'biceps'], glutes: ['Glúteos', 'pernas'], hamstrings: ['Posterior de coxa', 'pernas'],
  lats: ['Dorsais', 'costas'], 'lower back': ['Lombar', 'costas'], 'middle back': ['Meio das costas', 'costas'],
  neck: ['Pescoço', 'ombros'], quadriceps: ['Quadríceps', 'pernas'], shoulders: ['Ombros', 'ombros'],
  traps: ['Trapézio', 'costas'], triceps: ['Tríceps', 'triceps'],
};
const EQUIP = {
  bands: 'elástico', barbell: 'barra', 'body only': 'peso do corpo', cable: 'polia', dumbbell: 'halteres',
  'e-z curl bar': 'barra W', 'exercise ball': 'bola', 'foam roll': 'rolo', kettlebells: 'kettlebell',
  machine: 'máquina', 'medicine ball': 'medicine ball', other: 'outro',
};
// Palavras-chave em português para achar os exercícios que ainda não têm nome traduzido.
const KEYWORDS = [
  [/squat/i, 'agachamento'], [/bench press|chest press/i, 'supino'], [/curl/i, 'rosca'], [/\brows?\b/i, 'remada'],
  [/deadlift/i, 'levantamento terra'], [/lunge/i, 'avanço passada'], [/raise|lateral/i, 'elevação'],
  [/pulldown/i, 'puxada'], [/fly|flye/i, 'crucifixo'], [/shrug/i, 'encolhimento'], [/calf/i, 'panturrilha'],
  [/push-?up/i, 'flexão'], [/pull-?up|chin-?up/i, 'barra fixa'], [/crunch|sit-?up/i, 'abdominal'],
  [/plank/i, 'prancha'], [/shoulder press|military/i, 'desenvolvimento'], [/stretch/i, 'alongamento'],
  [/dips?\b/i, 'mergulho paralelas'], [/jump/i, 'salto'], [/incline/i, 'inclinado'], [/decline/i, 'declinado'],
  [/run|sprint/i, 'corrida'], [/leg press/i, 'leg press'], [/extension/i, 'extensão'],
];

const known = new Set(src.map((e) => e.id));
for (const id of Object.keys(names)) if (!known.has(id)) throw new Error(`Tradução sem exercício: ${id}`);

const out = src.map((e) => {
  const [muscle, group] = MUSCLE[e.primaryMuscles[0]];
  const row = {
    id: e.id, name: names[e.id] ?? e.name, muscle,
    group: e.category === 'cardio' ? 'cardio' : group,
    equipment: EQUIP[e.equipment] ?? '',
  };
  if (names[e.id]) row.alt = e.name;
  else row.alt = KEYWORDS.filter(([re]) => re.test(e.name)).map(([, k]) => k).join(' ') || undefined;
  if (names[e.id]) row.pt = 1;
  return row;
});
await writeFile(new URL('../data/exercises.json', import.meta.url), JSON.stringify(out));
console.log(`${out.length} exercícios, ${Object.keys(names).length} com nome em português`);
