import { db, load, syncCurrentWeight } from './db.js';
import { today, addDays, parseDay, parseNum, toUnit, toKg } from './calc.js';
import { html, icon, n1, openSheet, closeSheet, toast, field, formError } from './ui.js';
import { lineChart } from './charts.js';
import { render, state } from './app.js';

const PERIODS = [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [182, '6 meses'], [365, '1 ano'], [0, 'Tudo']];
const long = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
let points = [];

export async function weightView() {
  const { unit } = load('settings'); const { targetWeight } = load('profile');
  const all = await db.weights.orderBy('date').toArray();
  const from = state.period ? addDays(today(), -state.period + 1) : '';
  points = all.filter((w) => w.date >= from).map((w) => ({ date: w.date, value: toUnit(w.weight_kg, unit) }));
  const f = (kg) => html`${n1(toUnit(kg, unit))} <small class="muted">${unit}</small>`;
  const diff = all.length ? all.at(-1).weight_kg - all[0].weight_kg : 0;
  return html`<header class="top"><h1>Peso</h1><button class="btn" data-act="openWeight">${icon('plus')}Registrar peso</button></header>
  ${all.length === 0 ? html`<p class="empty">Registre seu peso para começar o gráfico. Uma ou duas vezes por semana já mostra a tendência.</p>` : html`
  <div class="chips" role="group" aria-label="Período">${PERIODS.map(([d, l]) => html`<button data-act="period" data-d="${d}" aria-pressed="${state.period === d}">${l}</button>`)}</div>
  <div class="card">${points.length ? html`<div class="chart"><canvas id="weight-chart" role="img" aria-label="Evolução do peso em ${unit}. Os valores estão na lista de registros abaixo."></canvas></div>` : html`<p class="empty">Nenhum registro neste período.</p>`}</div>
  <dl class="stats two section"><div><dt>Atual</dt><dd>${f(all.at(-1).weight_kg)}</dd></div><div><dt>Inicial</dt><dd>${f(all[0].weight_kg)}</dd></div>
    <div><dt>Diferença total</dt><dd>${diff > 0 && '+'}${f(diff)}</dd></div><div><dt>Meta</dt><dd>${targetWeight ? f(targetWeight) : html`<a class="link small" href="#perfil">Definir no Perfil</a>`}</dd></div></dl>
  <section class="section"><h2>Registros</h2><ul class="list">${[...all].reverse().map((w) => html`<li class="swipe"><button class="row" data-act="openWeight" data-kind="weights" data-id="${w.date}"><span class="grow">${long.format(parseDay(w.date))}</span><span>${n1(toUnit(w.weight_kg, unit))} ${unit}</span></button></li>`)}</ul></section>`}`;
}
export function afterWeight(root) {
  const c = root.querySelector('#weight-chart');
  if (c) lineChart(c, points, load('settings').unit);
}

export const actions = {
  period: (el) => { state.period = Number(el.dataset.d); return render(); },
  openWeight: async (el) => {
    const { unit } = load('settings'); const row = el.dataset.id && await db.weights.get(el.dataset.id);
    const kg = row?.weight_kg ?? load('currentWeight');
    openSheet(row ? 'Editar peso' : 'Registrar peso', html`<form data-form="saveWeight" data-old="${row?.date}" class="stack">
      ${field('Peso', 'weight', kg ? n1(toUnit(kg, unit)) : '', { mode: 'decimal', suffix: unit, required: true, auto: true })}
      <label class="field"><span>Data</span><input type="date" name="date" value="${row?.date ?? today()}" max="${today()}" required></label>
      <p class="error" role="alert"></p><button class="btn block">Salvar peso</button>
      ${row && html`<button type="button" class="btn danger block" data-act="deleteItem" data-kind="weights" data-id="${row.date}">Excluir</button>`}</form>`);
  },
};
export const forms = {
  saveWeight: async (d, form) => {
    const { unit } = load('settings'); const v = parseNum(d.get('weight')); const kg = v === null ? 0 : toKg(v, unit);
    if (!(kg >= 20 && kg <= 400)) return formError(form, `Informe um peso válido em ${unit}, por exemplo ${unit === 'kg' ? '83,4' : '183,9'}.`);
    if (d.get('date') > today()) return formError(form, 'A data não pode estar no futuro.');
    if (form.dataset.old && form.dataset.old !== d.get('date')) await db.weights.delete(form.dataset.old);
    await db.weights.put({ date: d.get('date'), weight_kg: Math.round(kg * 100) / 100 });
    await syncCurrentWeight(); closeSheet(); await render(); toast('Peso registrado');
  },
};
