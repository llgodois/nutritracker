import { db, syncCurrentWeight } from './db.js';
import { today } from './calc.js';
import { html, icon, closeSheet, toast, runUndo, enableSwipe } from './ui.js';
import { destroyCharts } from './charts.js';
import * as food from './view-food.js';
import * as recipes from './view-recipes.js';
import * as body from './view-body.js';
import * as weight from './view-weight.js';
import * as workout from './view-workout.js';
import { actions as rest, mountRest } from './rest.js';
import * as profile from './view-profile.js';

export const state = { day: today(), period: 30, workoutTab: 'historico', exercise: null, metric: 'carga', bodyTab: 'peso', part: 'cintura' };

const TABS = {
  inicio: ['Início', 'home', food.homeView], diario: ['Diário', 'list', food.diaryView, food.afterDiary],
  peso: ['Peso', 'scale', weight.weightView, weight.afterWeight], treino: ['Treino', 'dumbbell', workout.workoutView, workout.afterWorkout],
  perfil: ['Perfil', 'user', profile.profileView],
};
const tab = () => (TABS[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio');
const view = document.getElementById('view');

let turn = 0;
export async function render() {
  const mine = ++turn; const name = tab(); const [label, , draw, after] = TABS[name];
  const content = await draw();
  if (mine !== turn) return;
  destroyCharts();
  view.innerHTML = content;
  document.title = `${label} · NutriTracker`;
  document.getElementById('fab').hidden = !['inicio', 'diario'].includes(name);
  document.getElementById('tabs').innerHTML = html`${Object.entries(TABS).map(([k, [l, i]]) => html`<a href="#${k}" ${k === name && html`aria-current="page"`}>${icon(i)}${l}</a>`)}`;
  after?.(view);
}

async function deleteItem({ kind, id }) {
  const table = { meals: db.meals, weights: db.weights, workouts: db.workouts, templates: db.templates, recipes: db.recipes, measures: db.measures }[kind];
  const row = await table.get(id);
  if (!row) return;
  await table.delete(id);
  if (kind === 'weights') await syncCurrentWeight();
  closeSheet(); await render();
  toast('Registro excluído', async () => { await table.put(row); if (kind === 'weights') await syncCurrentWeight(); await render(); });
}

const actions = {
  closeSheet, undo: runUndo, deleteItem: (el) => deleteItem(el.dataset),
  ...rest, ...food.actions, ...recipes.actions, ...weight.actions, ...body.actions, ...workout.actions, ...profile.actions,
};
const forms = { ...food.forms, ...recipes.forms, ...weight.forms, ...body.forms, ...workout.forms, ...profile.forms };
const changes = {
  ...profile.changes,
  pickDay: (el) => { if (el.value && el.value <= today()) { state.day = el.value; return render(); } },
  ...workout.changes, ...food.changes,
  pickExercise: (el) => { state.exercise = el.value; return render(); },
};
const inputs = { foodSearch: food.onFoodSearch, exerciseSearch: workout.onExerciseSearch };

const guard = async (fn) => {
  try { await fn(); } catch (e) { console.error(e); toast('Algo deu errado e a ação não foi concluída. Tente de novo.'); }
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) guard(() => actions[el.dataset.act](el));
  else if (e.target.id === 'sheet') closeSheet(); // toque fora do painel
});
document.addEventListener('submit', (e) => {
  const form = e.target; e.preventDefault();
  if (form.dataset.busy) return;
  form.dataset.busy = 1;
  guard(() => forms[form.dataset.form](new FormData(form), form)).finally(() => delete form.dataset.busy);
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.input) inputs[el.dataset.input](el);
  else if (el.form?.dataset.form === 'plates') workout.onPlates(el.form);
  else if (el.name === 'unit' && el.form?.dataset.form === 'saveMeal') food.onUnit(el);
  else if (el.name === 'qty') food.onQty(el);
  else if (el.form?.dataset.form === 'saveRecipe') recipes.onRecipeInput(el);
  else if (el.form && ['saveWorkout', 'saveTemplate'].includes(el.form.dataset.form)) workout.onWorkoutInput(el);
});
document.addEventListener('change', (e) => { const fn = changes[e.target.dataset.change]; if (fn) guard(() => fn(e.target)); });
document.getElementById('sheet').addEventListener('close', (e) => { mountRest(); e.target.innerHTML = ''; if (tab() === 'treino') guard(render); });
document.getElementById('sheet').addEventListener('sheet', mountRest);
enableSwipe(view, (d) => guard(() => deleteItem(d)));

window.addEventListener('hashchange', () => guard(async () => { closeSheet(); await render(); window.scrollTo(0, 0); }));
let lastDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || lastDay === today()) return;
  if (state.day === lastDay) state.day = today();
  lastDay = today(); guard(render);
});
setInterval(food.tickFasting, 30000);

profile.applyTheme();
guard(render);
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
