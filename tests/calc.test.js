import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../js/calc.js';

test('números em formato brasileiro', () => {
  assert.equal(c.parseNum('83,4'), 83.4);
  assert.equal(c.parseNum('83.4'), 83.4);
  assert.equal(c.parseNum('1.234,5'), 1234.5);
  assert.equal(c.parseNum(''), null);
  assert.equal(c.parseNum('abc'), null);
});
test('porção proporcional', () => {
  assert.deepEqual(c.portion({ calories: 130, carbs: 28.3, fat: 0.3, protein: 2.5 }, 150),
    { calories: 195, carbs: 42.5, fat: 0.5, protein: 3.8, fiber: null, sodium: null });
});
test('Mifflin-St Jeor', () => {
  const g = c.calcGoals({ sex: 'M', age: 30, height: 180, activity: 'sedentario', objective: 'manter' }, 80);
  assert.equal(g.calories, 2136); // (800 + 1125 - 150 + 5) * 1,2
  const low = c.calcGoals({ sex: 'F', age: 60, height: 150, activity: 'sedentario', objective: 'perder' }, 45);
  assert.equal(low.calories, 1200);
});
test('sequência de dias', () => {
  assert.equal(c.streak(['2026-12-29', '2026-12-30', '2026-12-31'], '2026-12-31'), 3);
  assert.equal(c.streak(['2026-12-29', '2026-12-30'], '2026-12-31'), 2);
  assert.equal(c.streak(['2026-12-28'], '2026-12-31'), 0);
});
test('semana começa na segunda e atravessa o ano', () => {
  assert.equal(c.weekStart('2027-01-03'), '2026-12-28');
  assert.equal(c.weekStart('2026-12-28'), '2026-12-28');
});
test('recordes: primeira vez é referência, empate não conta', () => {
  const w = (id, date, kg) => ({ id, date, exercises: [{ name: 'Supino', sets: [{ reps: 8, weight_kg: kg }] }] });
  const { best, byWorkout } = c.personalRecords([w('c', '2026-12-03', 70), w('a', '2026-12-01', 60), w('b', '2026-12-02', 70)]);
  assert.deepEqual([...byWorkout.keys()], ['b']);
  assert.equal(best.get('Supino').date, '2026-12-02');
});
test('resumo semanal', () => {
  const s = c.weekSummary([{ date: '2026-12-31', calories: 2000 }, { date: '2026-12-30', calories: 1000 }, { date: '2026-12-01', calories: 9000 }], 2000, '2026-12-31');
  assert.deepEqual(s, { days: 2, average: 1500, onTarget: 1 });
});
test('volume e semanas', () => {
  const w = { date: '2026-12-31', exercises: [{ sets: [{ reps: 10, weight_kg: 60 }, { reps: 8, weight_kg: 70 }] }] };
  assert.equal(c.volume(w), 1160);
  const weeks = c.perWeek([w], c.volume, 3, '2026-12-31');
  assert.deepEqual(weeks.map((x) => x.value), [0, 0, 1160]);
});
test('busca ignora acento e ordem', () => {
  assert.ok(c.matches('halteres triceps', 'Tríceps testa com halteres'));
  assert.ok(!c.matches('rosca', 'Supino'));
});
test('modelos: última série por exercício e próximo nome', () => {
  const w = (date, kg) => ({ date, exercises: [{ name: 'Supino', sets: [{ reps: 8, weight_kg: kg }] }] });
  assert.equal(c.lastSets([w('2026-12-20', 70), w('2026-12-10', 60)]).get('Supino')[0].weight_kg, 70);
  assert.equal(c.nextTemplateName([]), 'Treino A');
  assert.equal(c.nextTemplateName(['treino a', 'Pernas', 'Treino C']), 'Treino B');
});
test('marmita: divide a panela em porções', () => {
  const r = { portions: 4, items: [
    { name: 'Arroz', grams: 600, calories: 128, carbs: 28.1, fat: 0.2, protein: 2.5, fiber: 1.6, sodium: 1 },
    { name: 'Frango', grams: 400, calories: 159, carbs: 0, fat: 2.5, protein: 32, fiber: 0, sodium: 50 }] };
  const s = c.recipeServing(r);
  assert.equal(s.calories, 351); assert.equal(s.quantity_g, 250); assert.equal(s.protein, 35.8); assert.equal(s.sodium, 52);
  assert.equal(c.recipeServing({ ...r, cooked_g: 800 }, 2).quantity_g, 400);
  assert.equal(c.recipeServing({ ...r, items: [{ ...r.items[0], fiber: null }] }).fiber, null);
});
test('aquecimento não conta; 1RM; anilhas', () => {
  const w = { id: 'x', date: '2026-12-31', exercises: [{ name: 'Supino', muscle: 'Peito', sets: [{ kind: 'aquecimento', reps: 10, weight_kg: 200 }, { reps: 10, weight_kg: 60 }] }] };
  assert.equal(c.volume(w), 600);
  assert.equal(c.personalRecords([w]).best.get('Supino').weight_kg, 60);
  assert.equal(c.best1rm(w.exercises[0].sets), 80);
  assert.equal(c.oneRepMax({ reps: 20, weight_kg: 50 }), 0);
  assert.deepEqual(c.setsByMuscle([w], '2026-12-31')[0], { group: 'Peito', now: 1, before: 0 });
  assert.deepEqual(c.platesPerSide(82.5, 20, [25, 20, 15, 10, 5, 2.5, 1.25]), { plates: [25, 5, 1.25], rest: 0 });
  assert.equal(c.platesPerSide(61, 20, [20, 10, 1.25]).rest, 1);
});
test('sugestão de carga', () => {
  const plan = [{ reps: 10, weight_kg: 0 }, { reps: 10, weight_kg: 0 }]; const did = (a, b, kg = 60) => [{ kind: 'aquecimento', reps: 5, weight_kg: 30 }, { reps: a, weight_kg: kg }, { reps: b, weight_kg: kg }];
  assert.deepEqual(c.suggestLoad(plan, did(10, 11)), { up: true, step: 2.5, load: 62.5 });
  assert.deepEqual(c.suggestLoad(plan, did(10, 8)), { up: false, step: 2.5, load: 60 });
  assert.equal(c.suggestLoad(plan, did(10, 10, 12)).load, 13);
  assert.equal(c.suggestLoad([{ reps: null, weight_kg: 0 }], did(10, 10)), null);
  assert.equal(c.suggestLoad(plan, undefined), null);
});
test('tendência do peso considera os dias sem pesagem', () => {
  const t = c.weightTrend([{ date: '2026-01-01', weight_kg: 80 }, { date: '2026-01-02', weight_kg: 81 }, { date: '2026-03-31', weight_kg: 75 }]);
  assert.equal(c.round1(t[1].weight_kg), 80.1); assert.equal(c.round1(t[2].weight_kg), 75);
});
test('gasto real e revisão da meta', () => {
  const now = '2026-02-01'; const days = Array.from({ length: 28 }, (_, i) => c.addDays(now, i - 28));
  const profile = { objective: 'perder', targetWeight: 70, sex: 'M', height: 178, age: 30, goals: { calories: 2500, carbs: 300, fat: 70, protein: 150 } };
  const weights = days.map((date, i) => ({ date, weight_kg: 85 - i * 0.05 })); const meals = days.map((date) => ({ date, calories: 2200 }));
  const r = c.reviewGoal({ weights, meals, profile, now });
  assert.equal(r.tdee, 2590); assert.equal(r.goal, 2300); // ideal 2085, limitado a -200
  assert.equal(c.reviewGoal({ weights, meals, profile: { ...profile, targetWeight: 90 }, now }).goal, 2590);
  assert.equal(c.reviewGoal({ weights, meals, profile: { ...profile, height: 220 }, now }).change > 0, true); // IMC abaixo de 18,5
  assert.deepEqual(c.reviewGoal({ weights: weights.slice(0, 3), meals: [...meals.slice(0, 2), { date: days[5], calories: 300 }], profile, now }).missing, { weighIns: 3, span: 2, logged: 2 });
  assert.equal(c.reviewGoal({ weights: [], meals: [], profile, now }).missing.span, 0);
  const g = c.rescaleGoals(profile.goals, 2300);
  assert.equal(g.protein, 150); assert.ok(Math.abs(300 * 4 + 70 * 9 - 200 - (g.carbs * 4 + g.fat * 9)) < 10);
});
test('recorde não depende da ordem do banco quando dois treinos são no mesmo minuto', () => {
  const w = (id, kg, saved_at) => ({ id, saved_at, date: '2026-01-01', time: '10:00', exercises: [{ name: 'Supino', sets: [{ reps: 5, weight_kg: kg }] }] });
  assert.deepEqual([...c.personalRecords([w('b', 70, 2), w('a', 60, 1)]).byWorkout.keys()], ['b']);
});
