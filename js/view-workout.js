import { db, load, save, uuid } from './db.js';
import { byTime, today, parseDay, parseNum, toUnit, toKg, volume, personalRecords, lastSets, nextTemplateName, perWeek, weekStart, burned, CARDIO, isWork, best1rm, suggestLoad, setsByMuscle, platesPerSide } from './calc.js';
import { html, icon, n0, n1, plural, openSheet, closeSheet, toast, field, select, formError } from './ui.js';
import { GROUPS, searchLocal, searchWger, rememberExercise } from './exercises.js';
import { lineChart, weekBars } from './charts.js';
import { startRest, stopRest } from './rest.js';
import { render, state } from './app.js';

const TYPES = [['musculacao', 'Musculação'], ['cardio', 'Cardio'], ['funcional', 'Funcional'], ['outro', 'Outro']];
const typeName = (t) => TYPES.find(([k]) => k === t)[1];
const dateFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
const long = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
let charts = null;

export async function workoutView() {
  const all = await db.workouts.orderBy('date').toArray();
  const templates = (await db.templates.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  const { unit } = load('settings'); const pr = personalRecords(all);
  const draft = load('draft');
  charts = null;
  return html`<header class="top"><h1>Treino</h1><button class="btn" data-act="newWorkout">${icon('plus')}${draft ? 'Continuar treino' : 'Novo treino'}</button></header>
  <div class="seg" role="group" aria-label="Visualização">${[['historico', 'Histórico'], ['evolucao', 'Evolução']].map(([k, l]) => html`<button data-act="workoutTab" data-tab="${k}" aria-pressed="${state.workoutTab === k}">${l}</button>`)}</div>
  ${state.workoutTab === 'historico' && savedList(templates, all)}
  ${all.length === 0 ? html`<p class="empty">Nenhum treino registrado ainda. Faça o primeiro para acompanhar cargas, volume e frequência.</p>`
    : state.workoutTab === 'historico' ? history(all, pr, unit) : evolution(all, pr, unit)}`;
}

function savedList(templates, all) {
  const last = new Map();
  for (const w of all) if (w.template_id) last.set(w.template_id, w.date); // já vem em ordem de data
  return html`<section><div class="group-head" style="margin-top:0"><h2>Treinos salvos</h2><button class="link small" data-act="newTemplate">${load('draftTemplate') ? 'Continuar criação' : 'Criar treino'}</button></div>
  ${templates.length === 0 ? html`<p class="small muted">Monte seu Treino A, B, C e comece cada um com os exercícios e as cargas já preenchidos.</p>` : html`<ul class="list">${templates.map((t) => html`<li class="swipe"><div class="row" data-kind="templates" data-id="${t.id}">
    <button class="grow start" data-act="startTemplate" data-id="${t.id}"><span class="grow"><span class="title">${t.name}</span><span class="meta">${t.exercises.length ? plural(t.exercises.length, 'exercício', 'exercícios') : t.type === 'cardio' ? CARDIO[t.activity]?.[0] : typeName(t.type)} · ${last.has(t.id) ? `último em ${dateFmt.format(parseDay(last.get(t.id)))}` : 'ainda não feito'}</span></span><span class="go">Iniciar</span></button>
    <button class="icon-btn" data-act="editTemplate" data-id="${t.id}" aria-label="Editar ${t.name}">${icon('pencil')}</button></div></li>`)}</ul>`}</section>`;
}

function history(all, pr, unit) {
  const weeks = Map.groupBy ? Map.groupBy([...all].sort(byRecent), (w) => weekStart(w.date)) : groupBy([...all].sort(byRecent), (w) => weekStart(w.date));
  return [...weeks].map(([week, items]) => html`<section><div class="group-head"><h2>${week === weekStart(today()) ? 'Esta semana' : `Semana de ${long.format(parseDay(week))}`}</h2><span class="muted small">${plural(items.length, 'treino', 'treinos')}</span></div>
    <ul class="list">${items.map((w) => html`<li class="swipe"><button class="row" data-act="editWorkout" data-kind="workouts" data-id="${w.id}"><span class="grow">
      <span class="title">${w.template_name ? w.template_name : w.type === 'cardio' ? CARDIO[w.activity]?.[0] ?? 'Cardio' : typeName(w.type)}</span>
      <span class="meta">${dateFmt.format(parseDay(w.date))}${w.time && `, ${w.time}`}${w.exercises.length > 0 && html`<br>${w.exercises.map((e) => e.name).join(', ')}`}</span>
      ${pr.byWorkout.get(w.id) && html`<span class="pr">${icon('trophy')}Recorde: ${pr.byWorkout.get(w.id).join(', ')}</span>`}</span>
      <span class="right">${volume(w) > 0 && html`${n0(toUnit(volume(w), unit))} ${unit}<span class="meta">volume</span>`}${volume(w) === 0 && w.duration_min > 0 && html`${n0(w.duration_min)} min${w.distance_km > 0 && html`<span class="meta">${n1(w.distance_km)} km</span>`}`}</span></button></li>`)}</ul></section>`);
}
const byRecent = (a, b) => byTime(b, a);
const groupBy = (list, fn) => list.reduce((m, x) => m.set(fn(x), [...(m.get(fn(x)) ?? []), x]), new Map());

function evolution(all, pr, unit) {
  const names = [...pr.best.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (!names.includes(state.exercise)) state.exercise = names[0] ?? null;
  const top = new Map();
  for (const w of all) for (const e of w.exercises) if (e.name === state.exercise) {
    const max = state.metric === '1rm' ? best1rm(e.sets) : Math.max(0, ...e.sets.filter(isWork).map((s) => s.weight_kg));
    if (max > (top.get(w.date) ?? 0)) top.set(w.date, max);
  }
  const rm = new Map();
  for (const w of all) for (const e of w.exercises) rm.set(e.name, Math.max(rm.get(e.name) ?? 0, best1rm(e.sets)));
  const muscles = setsByMuscle(all); const most = Math.max(1, ...muscles.map((m) => Math.max(m.now, m.before)));
  charts = {
    load: [...top].map(([date, kg]) => ({ date, value: toUnit(kg, unit) })),
    volume: perWeek(all, (w) => toUnit(volume(w), unit)), freq: perWeek(all, () => 1), unit,
  };
  const table = (head, rows) => html`<details><summary>Ver dados</summary><table><tr><th>${head[0]}</th><th>${head[1]}</th></tr>${rows.map(([a, b]) => html`<tr><td>${a}</td><td>${b}</td></tr>`)}</table></details>`;
  const weekTable = (ws, u) => table(['Semana de', u], ws.map((w) => [long.format(parseDay(w.week)), n0(w.value)]));
  return html`${names.length > 0 && html`<section><h2>Carga por exercício</h2><select data-change="pickExercise" aria-label="Exercício" style="margin:10px 0">${names.map((n) => html`<option ${n === state.exercise && html`selected`}>${n}</option>`)}</select>
    <div class="chips" role="group" aria-label="Medida do gráfico">${[['carga', 'Maior carga'], ['1rm', '1RM estimado']].map(([k, l]) => html`<button data-act="metric" data-m="${k}" aria-pressed="${state.metric === k}">${l}</button>`)}</div>
    <div class="card"><p class="small muted">${state.metric === '1rm' ? `Peso que você levantaria em 1 repetição, em ${unit}, estimado por séries de até 12` : `Maior carga do dia, em ${unit}`}</p>${charts.load.length ? html`<div class="chart"><canvas id="c-load" role="img" aria-label="Evolução de carga em ${state.exercise}"></canvas></div>` : html`<p class="empty">Sem séries de até 12 repetições para estimar.</p>`}${table(['Data', unit], charts.load.map((p) => [long.format(parseDay(p.date)), n1(p.value)]))}</div></section>
  <section class="section"><h2>Séries por músculo</h2><ul class="muscles">${muscles.map((m) => html`<li><span>${m.group}</span><span class="bar" style="--c:var(--chart)"><i style="width:${(m.now / most) * 100}%"></i></span><span class="right"><b>${m.now}</b> <small class="muted">média ${n1(m.before)}</small></span></li>`)}</ul>
    <p class="small muted">Séries desta semana e média das 4 anteriores. Aquecimento não conta.</p></section>
  <section class="section"><h2>Volume por semana</h2><div class="card"><p class="small muted">Séries × repetições × carga, em ${unit}</p><div class="chart"><canvas id="c-vol" role="img" aria-label="Volume total por semana"></canvas></div>${weekTable(charts.volume, unit)}</div></section>`}
  <section class="section"><h2>Treinos por semana</h2><div class="card"><div class="chart"><canvas id="c-freq" role="img" aria-label="Quantidade de treinos por semana"></canvas></div>${weekTable(charts.freq, 'Treinos')}</div></section>
  ${names.length > 0 && html`<section class="section"><h2>Recordes pessoais</h2><ul class="list">${[...pr.best.values()].sort((a, b) => b.date.localeCompare(a.date)).map((r) => html`<li class="row"><span class="grow"><span class="title">${r.name}</span><span class="meta">${long.format(parseDay(r.date))}${rm.get(r.name) > 0 && ` · 1RM estimado ${n0(toUnit(rm.get(r.name), unit))} ${unit}`}</span></span><span class="right">${n1(toUnit(r.weight_kg, unit))} ${unit}<span class="meta">${plural(r.reps, 'repetição', 'repetições')}</span></span></li>`)}</ul></section>`}`;
}
export function afterWorkout(root) {
  if (!charts) return;
  const $ = (s) => root.querySelector(s);
  if ($('#c-load')) lineChart($('#c-load'), charts.load, charts.unit);
  if ($('#c-vol')) { weekBars($('#c-vol'), charts.volume, ` ${charts.unit}`); }
  weekBars($('#c-freq'), charts.freq, ' treino(s)');
}

/* ---------- Formulário: o rascunho fica salvo, então fechar o app no meio do treino não perde nada ---------- */
let leftAt = 0; // posição da tela ao abrir a calculadora
let draft = null; let group = ''; let results = new Map(); let timer; let abort; let searchTurn = 0;
const slot = () => (draft.template ? 'draftTemplate' : 'draft');
const keep = () => { if (!draft.id) save(slot(), draft); }; // edições só valem ao salvar
const nowTime = () => new Date().toTimeString().slice(0, 5);
const show = (v) => (v === null || v === undefined || v === '' ? '' : v);
const inUnit = (kg) => n1(toUnit(kg, load('settings').unit)).replace(/\./g, '');

// kg e shown guardam o valor original: carga não alterada não sofre erro de conversão de unidade
const formSet = (s) => { const v = s.weight_kg > 0 ? inUnit(s.weight_kg) : ''; return { reps: show(s.reps), load: v, kg: s.weight_kg, shown: v, kind: s.kind }; };
const KINDS = [['', 'Série normal'], ['aquecimento', 'Aquecimento'], ['falha', 'Até a falha'], ['drop', 'Drop set']];
const onSameSheet = () => Boolean(document.querySelector('#sheet [data-form=saveWorkout], #sheet [data-form=saveTemplate]'));
const listSets = (sets, unit) => `${sets.filter(isWork).map((s) => `${s.reps} × ${inUnit(s.weight_kg)}`).join(', ')} ${unit}`;

/** Converte as séries do formulário para kg. Devolve null se algo não for válido. */
function readSets(e, unit, blankReps) {
  const sets = e.sets.map((s) => {
    const v = String(s.load).trim() ? parseNum(s.load) : 0;
    const reps = blankReps && !String(s.reps).trim() ? null : parseNum(s.reps) ?? NaN;
    return { ...(s.kind && { kind: s.kind }), reps, weight_kg: s.kg !== undefined && s.load === s.shown ? s.kg : v === null ? NaN : Math.round(toKg(v, unit) * 100) / 100 };
  });
  const ok = sets.length && sets.every((s) => ((blankReps && s.reps === null) || (Number.isInteger(s.reps) && s.reps > 0)) && s.weight_kg >= 0);
  return ok ? sets : null;
}

function workoutSheet() {
  const { unit } = load('settings'); const strength = draft.type === 'musculacao'; const cardio = draft.type === 'cardio';
  const tpl = draft.template; const live = !tpl && !draft.id; // treino acontecendo agora
  let n = 0;
  const title = tpl ? (draft.id ? 'Editar treino salvo' : 'Criar treino salvo') : draft.id ? 'Editar treino' : draft.template_name || 'Novo treino';
  const basics = html`${select('Tipo', 'type', TYPES, draft.type)}
    ${!tpl && html`<div class="two-col"><label class="field"><span>Data</span><input type="date" name="date" value="${draft.date}" max="${today()}"></label><label class="field"><span>Hora</span><input type="time" name="time" value="${draft.time}"></label></div>`}`;
  openSheet(title, html`<form data-form="${tpl ? 'saveTemplate' : 'saveWorkout'}" class="stack" novalidate>
    ${tpl && field('Nome', 'name', draft.name, { hint: 'Por exemplo: Treino A, Peito e tríceps' })}
    ${live && draft.template_name ? html`<details class="when"><summary>Tipo, data e hora</summary><div class="stack">${basics}</div></details>` : basics}
    ${cardio && select('Atividade', 'activity', Object.entries(CARDIO).map(([k, [l]]) => [k, l]), draft.activity)}
    ${strength && html`${draft.exercises.map((e, i) => html`<section class="ex"><div class="ex-head"><div class="grow"><h3>${e.name}</h3><span class="small muted">${e.muscle}${e.last && html`<br>Última vez: ${e.last}`}</span>${e.suggest && (e.suggest.up ? html`<p class="small">Completou tudo. <button type="button" class="link" data-act="applyLoad" data-i="${i}">Subir ${n1(e.suggest.step)} ${unit}</button></p>` : html`<p class="small muted">Faltaram repetições: mantenha ${n1(e.suggest.load)} ${unit}.</p>`)}</div><button type="button" class="icon-btn" data-act="removeExercise" data-i="${i}" aria-label="Remover ${e.name}">${icon('trash')}</button></div>
      ${(n = 0, false)}<div class="set head"><span></span><span>Repetições</span><span>Carga (${unit})</span><span></span></div>
      ${e.sets.map((s, j) => html`<div class="set ${s.done && 'done'}"><label class="kind ${s.kind}"><span aria-hidden="true">${s.kind ? { aquecimento: 'A', falha: 'F', drop: 'D' }[s.kind] : (n += 1)}</span><select data-change="setKind" data-i="${i}" data-j="${j}" aria-label="Tipo da série ${j + 1}">${KINDS.map(([k, l]) => html`<option value="${k}" ${k === (s.kind ?? '') && html`selected`}>${l}</option>`)}<option value="remove">Remover série</option></select></label><input data-set="${i}.${j}.reps" inputmode="numeric" value="${show(s.reps)}" aria-label="Repetições da série ${j + 1}"><input data-set="${i}.${j}.load" inputmode="decimal" value="${show(s.load)}" aria-label="Carga da série ${j + 1}">${live ? html`<button type="button" class="icon-btn tick" data-act="tickSet" data-i="${i}" data-j="${j}" aria-pressed="${Boolean(s.done)}" aria-label="Série ${j + 1} feita">${icon('check')}</button>` : html`<button type="button" class="icon-btn" data-act="removeSet" data-i="${i}" data-j="${j}" aria-label="Remover série ${j + 1}">${icon('close')}</button>`}</div>`)}
      <button type="button" class="link" data-act="addSet" data-i="${i}">Adicionar série</button> <button type="button" class="link quiet-link" data-act="openPlates" data-i="${i}">Anilhas</button></section>`)}
      <button type="button" class="btn quiet block" data-act="openExercises">${icon('plus')}Adicionar exercício</button>`}
    ${strength && live && html`<label class="field"><span>Descanso ao marcar uma série</span><select data-change="restTime">${[[0, 'Sem cronômetro'], [30, '30 segundos'], [60, '1 minuto'], [90, '1 min 30 s'], [120, '2 minutos'], [180, '3 minutos'], [240, '4 minutos']].map(([v, l]) => html`<option value="${v}" ${v === load('settings').rest && html`selected`}>${l}</option>`)}</select></label>`}
    ${tpl ? html`${field('Duração', 'duration', show(draft.duration), { mode: 'decimal', suffix: 'min, opcional' })}
    ${strength && html`<p class="small muted">Repetições e carga são opcionais. Ao iniciar, o app usa os valores da última vez. Com as repetições preenchidas, ele também avisa quando subir a carga.</p>`}
    <p class="error" role="alert"></p><button class="btn block">Salvar modelo</button>` : html`<div class="two-col">${field('Duração', 'duration', show(draft.duration), { mode: 'decimal', suffix: strength ? 'min, opcional' : 'min' })}
    ${cardio ? field('Distância', 'distance', show(draft.distance), { mode: 'decimal', suffix: 'km, opcional' }) : field('Calorias', 'calories', show(draft.calories), { mode: 'numeric', suffix: 'kcal' })}</div>
    ${cardio && field('Calorias', 'calories', show(draft.calories), { mode: 'numeric', suffix: 'kcal' })}
    <p class="small muted">${load('currentWeight') ? 'As calorias são estimadas pela duração (MET). Ajuste se tiver um valor melhor.' : 'Calorias estimadas para 70 kg. Registre seu peso para uma conta mais precisa.'}</p>
    <p class="error" role="alert"></p><button class="btn block">Salvar treino</button>
    <button type="button" class="btn quiet block" data-act="templateFromWorkout">Usar como treino salvo</button>`}
    <button type="button" class="btn danger block" data-act="${draft.id ? 'deleteItem' : 'discardDraft'}" data-kind="${tpl ? 'templates' : 'workouts'}" data-id="${draft.id}">${draft.id ? 'Excluir treino' : 'Descartar treino'}</button></form>`, { keepScroll: onSameSheet() });
}

export function onWorkoutInput(el) {
  if (!draft) return;
  if (el.dataset.set) { const [i, j, k] = el.dataset.set.split('.'); draft.exercises[i].sets[j][k] = el.value; keep(); return; }
  if (!el.name) return;
  draft[el.name] = el.value;
  if (el.name === 'calories') draft.manual = el.value.trim() !== '';
  if (['type', 'activity', 'duration'].includes(el.name) && !draft.manual) {
    const min = parseNum(draft.duration);
    draft.calories = min > 0 ? burned(draft.type, draft.activity, min, load('currentWeight') ?? 70) : '';
    const c = el.form.elements.calories; if (c) c.value = draft.calories;
  }
  keep();
  if (el.name === 'type') { workoutSheet(); document.querySelector('#sheet select[name=type]').focus(); }
}

const exRow = (e) => { results.set(e.id, e); return html`<li><button class="row" data-act="pickExerciseItem" data-id="${e.id}"><span class="grow"><span class="title">${e.name}</span><span class="meta">${[e.muscle, e.equipment].filter(Boolean).join(' · ')}</span></span></button></li>`; };
async function exerciseResults(q) {
  const mine = ++searchTurn;
  const box = document.getElementById('ex-local'); const list = await searchLocal(q, group);
  if (mine !== searchTurn || !box.isConnected) return; // chegou uma busca mais nova
  box.innerHTML = html`${list.length ? html`<ul class="list">${list.map(exRow)}</ul>` : html`<p class="empty">Nenhum exercício encontrado na base do app.</p>`}`;
}
export function onExerciseSearch(input) {
  const q = input.value.trim(); const box = document.getElementById('ex-remote');
  clearTimeout(timer); abort?.abort(); box.innerHTML = ''; exerciseResults(q);
  if (q.length < 3 || !navigator.onLine) return;
  timer = setTimeout(async () => {
    abort = new AbortController(); const mine = abort;
    try {
      const list = (await searchWger(q, mine.signal)).filter((e) => !group || e.group === group);
      if (!mine.signal.aborted && box.isConnected && list.length) box.innerHTML = html`<h3 style="margin-top:12px">Mais no wger</h3><ul class="list">${list.map(exRow)}</ul>`;
    } catch { /* complemento opcional: a base embutida já respondeu */ }
  }, 500);
}
function addExercise(e) {
  draft.exercises.push({ name: e.name, exercise_id: e.id, muscle: e.muscle ?? '', sets: [{ reps: '', load: '' }] });
  keep(); workoutSheet();
  const inputs = document.querySelectorAll('#sheet [data-set$=".reps"]'); inputs[inputs.length - 1].focus();
}

export const actions = {
  workoutTab: (el) => { state.workoutTab = el.dataset.tab; return render(); },
  newWorkout: () => {
    draft = load('draft') ?? { id: null, type: 'musculacao', date: today(), time: nowTime(), activity: 'corrida', exercises: [], duration: '', distance: '', calories: '', manual: false };
    workoutSheet();
  },
  newTemplate: async () => {
    draft = load('draftTemplate') ?? { id: null, template: true, name: nextTemplateName((await db.templates.toArray()).map((t) => t.name)), type: 'musculacao', activity: 'corrida', exercises: [], duration: '' };
    workoutSheet();
  },
  editTemplate: async (el) => {
    const t = await db.templates.get(el.dataset.id);
    if (!t) return;
    draft = { id: t.id, template: true, name: t.name, type: t.type, activity: t.activity ?? 'corrida', duration: show(t.duration_min && n1(t.duration_min)), exercises: t.exercises.map((e) => ({ ...e, sets: e.sets.map(formSet) })) };
    workoutSheet();
  },
  templateFromWorkout: async () => {
    const names = (await db.templates.toArray()).map((t) => t.name);
    draft = { id: null, template: true, name: nextTemplateName(names), type: draft.type, activity: draft.activity, duration: draft.duration, exercises: draft.exercises.map(({ last, suggest, ...e }) => ({ ...e, sets: e.sets.map(({ done, ...s }) => s) })) };
    keep(); workoutSheet();
  },
  startTemplate: async (el) => {
    const t = await db.templates.get(el.dataset.id);
    if (!t) return;
    const open = load('draft');
    if (open && !el.dataset.force) {
      openSheet('Treino em andamento', html`<div class="stack"><p>Você ainda não salvou ${open.template_name ? `o ${open.template_name}` : 'o treino que começou'}.</p>
        <button class="btn block" data-act="newWorkout">Continuar esse treino</button><button class="btn danger block" data-act="startTemplate" data-id="${t.id}" data-force="1">Descartar e iniciar ${t.name}</button></div>`);
      return;
    }
    const { unit } = load('settings'); const last = lastSets(await db.workouts.toArray());
    const min = t.duration_min ?? 0;
    draft = {
      id: null, template_id: t.id, template_name: t.name, type: t.type, date: today(), time: nowTime(), activity: t.activity ?? 'corrida', distance: '', manual: false,
      duration: show(min && n1(min)), calories: min ? burned(t.type, t.activity, min, load('currentWeight') ?? 70) : '',
      exercises: t.exercises.map((e) => {
        const prev = last.get(e.name);
        const past = { true: prev?.filter(isWork) ?? [], false: prev?.filter((s) => !isWork(s)) ?? [] }; const at = { true: 0, false: 0 };
        return {
          ...e, last: past.true.length > 0 && listSets(prev, unit), suggest: suggestLoad(e.sets, prev, unit),
          sets: e.sets.map((s) => { const k = isWork(s); const p = past[k][at[k]++] ?? past[k].at(-1); return formSet({ ...(p ?? s), kind: s.kind }); }),
        };
      }),
    };
    keep(); workoutSheet();
  },
  editWorkout: async (el) => {
    const w = await db.workouts.get(el.dataset.id);
    if (!w) return;
    draft = {
      id: w.id, type: w.type, date: w.date, time: w.time ?? '', activity: w.activity ?? 'corrida', manual: true,
      duration: show(w.duration_min && n1(w.duration_min)), distance: show(w.distance_km && String(w.distance_km).replace('.', ',')), calories: show(w.calories),
      exercises: w.exercises.map((e) => ({ ...e, muscle: e.muscle ?? '', sets: e.sets.map(formSet) })),
      saved_at: w.saved_at ?? 0, template_id: w.template_id, template_name: w.template_name,
    };
    workoutSheet();
  },
  discardDraft: async () => { const old = draft; const key = slot(); draft = null; stopRest(); save(key, null); closeSheet(); await render(); toast('Treino descartado', async () => { save(key, old); await render(); }); },
  metric: (el) => { state.metric = el.dataset.m; return render(); },
  tickSet: (el) => {
    const s = draft.exercises[el.dataset.i].sets[el.dataset.j];
    if (!s.done && !(parseNum(s.reps) > 0)) { toast('Preencha as repetições antes de marcar a série.'); return; }
    s.done = !s.done; keep();
    el.setAttribute('aria-pressed', s.done); el.closest('.set').classList.toggle('done', s.done);
    if (s.done) startRest(load('settings').rest); else stopRest();
  },
  applyLoad: (el) => {
    const e = draft.exercises[el.dataset.i];
    for (const s of e.sets) { const v = parseNum(s.load); if (isWork(s) && !s.done && v > 0) s.load = n1(v + e.suggest.step).replace(/\./g, ''); }
    e.suggest = null; keep(); workoutSheet();
  },
  openPlates: (el) => {
    leftAt = document.querySelector('.sheet-body').scrollTop;
    const { unit, bar } = load('settings'); const loads = draft.exercises[el.dataset.i].sets.map((s) => parseNum(s.load) ?? 0);
    openSheet('Calculadora de anilhas', html`<form data-form="plates" class="stack"><div class="two-col">${field('Peso total', 'total', n1(Math.max(0, ...loads)).replace(/\./g, '') , { mode: 'decimal', suffix: unit, auto: true })}
      ${select('Barra', 'bar', (unit === 'lb' ? [[45, '45 lb'], [35, '35 lb'], [0, 'Sem barra']] : [[20, '20 kg (olímpica)'], [15, '15 kg'], [12, '12 kg'], [10, '10 kg'], [8, '8 kg'], [0, 'Sem barra']]).map(([v, l]) => [String(v), l]), String(bar))}</div><div id="plates" aria-live="polite"></div></form>`, { back: 'backToWorkout' });
    onPlates(document.querySelector('[data-form=plates]'));
  },
  finishWorkout: (el) => saveDraft(el.dataset.only === '1'),
  addSet: (el) => { const { sets } = draft.exercises[el.dataset.i]; const last = sets.at(-1); sets.push({ reps: last?.reps ?? '', load: last?.load ?? '' }); keep(); workoutSheet(); document.querySelector(`#sheet [data-set="${el.dataset.i}.${sets.length - 1}.reps"]`).focus(); },
  removeSet: (el) => { draft.exercises[el.dataset.i].sets.splice(el.dataset.j, 1); keep(); workoutSheet(); },
  removeExercise: (el) => { draft.exercises.splice(el.dataset.i, 1); keep(); workoutSheet(); },
  backToWorkout: () => { workoutSheet(); document.querySelector('.sheet-body').scrollTop = leftAt; leftAt = 0; },
  openExercises: async () => {
    group = ''; results = new Map();
    openSheet('Escolher exercício', html`<input type="search" data-input="exerciseSearch" id="ex-q" placeholder="Ex.: supino, agachamento" aria-label="Nome do exercício" autocomplete="off" autofocus>
      <div class="chips" style="margin-top:8px" role="group" aria-label="Grupo muscular">${GROUPS.map(([k, l]) => html`<button data-act="exGroup" data-g="${k}" aria-pressed="false">${l}</button>`)}</div>
      <button class="link" data-act="openCustomExercise">Criar exercício</button><div id="ex-local"></div><div id="ex-remote"></div>`, { back: 'backToWorkout' });
    await exerciseResults('');
  },
  exGroup: (el) => {
    group = group === el.dataset.g ? '' : el.dataset.g;
    el.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.g === group));
    onExerciseSearch(document.getElementById('ex-q'));
  },
  pickExerciseItem: async (el) => { const e = results.get(el.dataset.id); await rememberExercise(e); addExercise(e); },
  openCustomExercise: () => openSheet('Criar exercício', html`<form data-form="saveExercise" class="stack">${field('Nome', 'name', document.getElementById('ex-q')?.value, { required: true, auto: true })}${select('Grupo muscular', 'group', GROUPS, group || 'peito')}<p class="error" role="alert"></p><button class="btn block">Criar e adicionar</button></form>`, { back: 'openExercises' }),
};

export function onPlates(form) {
  const { unit } = load('settings'); const total = parseNum(form.elements.total.value) ?? 0; const bar = Number(form.elements.bar.value);
  save('settings', { ...load('settings'), bar });
  const { plates, rest } = platesPerSide(total, bar, unit === 'lb' ? [45, 35, 25, 10, 5, 2.5] : [25, 20, 15, 10, 5, 2.5, 1.25]);
  const count = plates.reduce((m, p) => m.set(p, (m.get(p) ?? 0) + 1), new Map()); const size = (p) => n1(p) === String(p).replace('.', ',') ? n1(p) : String(p).replace('.', ',');
  document.getElementById('plates').innerHTML = total < bar ? html`<p>O peso total é menor que a barra.</p>`
    : !plates.length ? html`<p>Só a barra, sem anilhas.${rest > 0 && ` Faltam ${size(rest)} ${unit}.`}</p>`
      : html`<p class="small muted">Em cada lado</p><p class="plates">${[...count].map(([p, q]) => html`<span><b>${q}</b> × ${size(p)} ${unit}</span>`)}</p>${rest > 0 && html`<p class="small muted">Não dá para montar o peso exato: faltam ${size(rest)} ${unit}, somando os dois lados.</p>`}`;
}

export const changes = {
  setKind: (el) => {
    const { sets } = draft.exercises[el.dataset.i];
    if (el.value === 'remove') sets.splice(el.dataset.j, 1); else sets[el.dataset.j].kind = el.value || undefined;
    keep(); workoutSheet();
  },
  restTime: (el) => save('settings', { ...load('settings'), rest: Number(el.value) }),
};

const saveError = (msg) => { if (!onSameSheet()) workoutSheet(); formError(document.querySelector('#sheet form'), msg); };

/** onlyDone descarta as séries que não foram marcadas como feitas. */
async function saveDraft(onlyDone) {
  const { unit } = load('settings'); const w = { id: draft.id ?? uuid(), saved_at: draft.saved_at ?? Date.now(), date: draft.date, time: draft.time, type: draft.type, exercises: [] };
  if (!w.date || w.date > today()) return saveError('Informe uma data que não esteja no futuro.');
  const num = (v) => (String(v ?? '').trim() ? parseNum(v) : null);
  for (const k of ['duration', 'distance', 'calories']) {
    if (String(draft[k] ?? '').trim() && !(num(draft[k]) >= 0)) return saveError('Use só números em duração, distância e calorias.');
  }
  const minutes = num(draft.duration);
  if (draft.type === 'musculacao') {
    if (!draft.exercises.length) return saveError('Adicione pelo menos um exercício.');
    for (const e of draft.exercises) {
      const picked = onlyDone ? { ...e, sets: e.sets.filter((s) => s.done) } : e;
      if (!picked.sets.length && onlyDone) continue;
      const sets = readSets(picked, unit);
      if (!sets) {
        return saveError(`Confira as séries de ${e.name}: repetições em número inteiro e carga vazia ou em número.`);
      }
      w.exercises.push({ name: e.name, exercise_id: e.exercise_id ?? null, muscle: e.muscle, sets });
    }
  } else if (!(minutes > 0)) return saveError('Informe a duração em minutos.');
  if (draft.type === 'cardio') { w.activity = draft.activity; w.distance_km = num(draft.distance); }
  if (draft.template_id) { w.template_id = draft.template_id; w.template_name = draft.template_name; }
  w.duration_min = minutes; w.calories = Math.round(num(draft.calories) ?? 0);
  await db.workouts.put(w);
  if (!draft.id) save('draft', null);
  stopRest();
  draft = null; closeSheet(); await render();
  const records = personalRecords(await db.workouts.toArray()).byWorkout.get(w.id);
  toast(records ? `Novo recorde em ${records.join(', ')}` : 'Treino salvo');
}

export const forms = {
  saveExercise: async (d, form) => {
    const name = d.get('name').trim();
    if (!name) return formError(form, 'Dê um nome ao exercício.');
    const e = { id: `custom:${uuid()}`, name, group: d.get('group'), muscle: GROUPS.find(([k]) => k === d.get('group'))[1], custom: true };
    await rememberExercise(e); addExercise(e);
  },
  saveTemplate: async (d, form) => {
    const { unit } = load('settings'); const name = d.get('name').trim(); const minutes = String(draft.duration).trim() ? parseNum(draft.duration) : null;
    if (!name) return formError(form, 'Dê um nome ao treino.');
    if (String(draft.duration).trim() && !(minutes > 0)) return formError(form, 'Informe a duração em minutos ou deixe vazia.');
    const t = { id: draft.id ?? uuid(), name, type: draft.type, activity: draft.activity, duration_min: minutes, exercises: [] };
    if (t.type === 'musculacao') {
      if (!draft.exercises.length) return formError(form, 'Adicione pelo menos um exercício.');
      for (const e of draft.exercises) {
        const sets = readSets(e, unit, true);
        if (!sets) return formError(form, `Confira as séries de ${e.name}: é preciso ter ao menos uma, com números ou em branco.`);
        t.exercises.push({ name: e.name, exercise_id: e.exercise_id ?? null, muscle: e.muscle, sets });
      }
    }
    await db.templates.put(t);
    if (!draft.id) save('draftTemplate', null);
    draft = null; closeSheet(); await render(); toast(`${name} salvo`);
  },
  saveWorkout: async () => {
    const sets = draft.type === 'musculacao' && !draft.id ? draft.exercises.flatMap((e) => e.sets) : []; const left = sets.filter((s) => !s.done).length;
    if (left === 0 || left === sets.length) return saveDraft(false);
    openSheet('Terminar treino?', html`<div class="stack"><p>${plural(left, 'série não foi marcada', 'séries não foram marcadas')} como feita${left > 1 && 's'}.</p>
      <button class="btn block" data-act="finishWorkout" data-only="1">Salvar só as marcadas</button><button class="btn quiet block" data-act="finishWorkout">Salvar todas</button></div>`, { back: 'backToWorkout' });
  },
};
