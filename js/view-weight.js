import { db, load, save, syncCurrentWeight } from './db.js';
import { today, addDays, parseDay, parseNum, toUnit, toKg, weightTrend, weightSlope, reviewGoal, rescaleGoals, REVIEW } from './calc.js';
import { html, icon, n0, n1, plural, openSheet, closeSheet, toast, field, formError } from './ui.js';
import { lineChart } from './charts.js';
import { bodySection, afterBody } from './view-body.js';
import { render, state } from './app.js';

const PERIODS = [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [182, '6 meses'], [365, '1 ano'], [0, 'Tudo']];
const long = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
let points = []; let trend = [];

/** Sugestão de meta de calorias, ou null se não houver o que mudar agora. */
export async function goalSuggestion() {
  const now = today(); const from = addDays(now, -REVIEW.days);
  const [weights, meals] = await Promise.all([db.weights.orderBy('date').toArray(), db.meals.where('date').aboveOrEqual(from).toArray()]);
  const r = reviewGoal({ weights, meals, profile: load('profile'), now });
  const reviewed = load('goalReview');
  return { ...r, due: Math.abs(r.change ?? 0) >= 50 && (!reviewed || reviewed <= addDays(now, -7)) };
}

async function goalCard() {
  const { unit } = load('settings'); const { goals } = load('profile'); const r = await goalSuggestion();
  if (r.missing) {
    const need = [[r.missing.weighIns < REVIEW.weighIns && `${plural(REVIEW.weighIns - r.missing.weighIns, 'pesagem', 'pesagens')}`], [r.missing.span < REVIEW.span && r.missing.weighIns >= REVIEW.weighIns && 'pesagens com 2 semanas entre a primeira e a última'], [r.missing.logged < REVIEW.logged && `${plural(REVIEW.logged - r.missing.logged, 'dia', 'dias')} com as refeições registradas`]].flat().filter(Boolean);
    return html`<section class="section"><h2>Gasto calórico real</h2><p class="small muted" style="margin-top:4px">O app compara o que você come com a mudança do seu peso e calcula quanto você gasta de verdade. Nas últimas 4 semanas, ainda falta: ${need.join(' e ')}.</p></section>`;
  }
  const kg = toUnit(r.perWeek, unit);
  const facts = html`<p>Você gasta cerca de <b>${n0(r.tdee)} kcal</b> por dia.</p><p class="small muted">Nas últimas 4 semanas: média de ${n0(r.average)} kcal por dia e ${Math.abs(kg) < 0.05 ? 'peso estável' : `${kg > 0 ? '+' : ''}${n1(kg)} ${unit} por semana`}. Dias com menos de 800 kcal ficam fora da conta.</p>`;
  if (r.implausible) return html`<section class="section"><h2>Gasto calórico real</h2><p class="small muted" style="margin-top:4px">Os registros das últimas 4 semanas não fecham com a mudança de peso. Confira se há refeições faltando ou pesos digitados errado.</p></section>`;
  return html`<section class="section"><h2>Gasto calórico real</h2><div class="stack" style="margin-top:8px">${facts}
    ${r.due ? html`<p>Sugestão: mudar a meta de ${n0(goals.calories)} para <b>${n0(r.goal)} kcal</b>.</p><div class="row-btns"><button class="btn" data-act="applyGoal" data-kcal="${r.goal}">Usar ${n0(r.goal)} kcal</button><button class="btn quiet" data-act="skipGoal">Agora não</button></div><p class="small muted">A proteína continua igual; carboidrato e gordura se ajustam. É uma estimativa e não substitui orientação de nutricionista.</p>`
    : html`<p class="small muted">${Math.abs(r.change) >= 50 ? 'A próxima revisão da meta aparece uma semana depois da última.' : `Sua meta de ${n0(goals.calories)} kcal está de acordo com o seu objetivo.`}</p>`}</div></section>`;
}

export async function weightView() {
  const seg = html`<div class="seg" role="group" aria-label="Visualização">${[['peso', 'Peso'], ['medidas', 'Medidas']].map(([k, l]) => html`<button data-act="bodyTab" data-tab="${k}" aria-pressed="${state.bodyTab === k}">${l}</button>`)}</div>`;
  if (state.bodyTab === 'medidas') {
    return html`<header class="top"><h1>Peso</h1><button class="btn" data-act="openMeasures">${icon('plus')}Registrar medidas</button></header>${seg}${await bodySection()}`;
  }
  const { unit } = load('settings'); const { targetWeight } = load('profile');
  const all = await db.weights.orderBy('date').toArray();
  const from = state.period ? addDays(today(), -state.period + 1) : '';
  points = all.filter((w) => w.date >= from).map((w) => ({ date: w.date, value: toUnit(w.weight_kg, unit) }));
  const smooth = weightTrend(all); const byDate = new Map(smooth.map((w) => [w.date, w.weight_kg]));
  trend = smooth.filter((w) => w.date >= from).map((w) => ({ date: w.date, value: toUnit(w.weight_kg, unit) }));
  const recent = all.filter((w) => w.date >= addDays(today(), -28)); const pace = recent.length > 1 && recent[0].date <= addDays(recent.at(-1).date, -7) ? weightSlope(recent) * 7 : null;
  const f = (kg) => html`${n1(toUnit(kg, unit))} <small class="muted">${unit}</small>`;
  const diff = all.length ? all.at(-1).weight_kg - all[0].weight_kg : 0;
  return html`<header class="top"><h1>Peso</h1><button class="btn" data-act="openWeight">${icon('plus')}Registrar peso</button></header>${seg}
  ${all.length === 0 ? html`<p class="empty">Registre seu peso para começar o gráfico. Uma ou duas vezes por semana já mostra a tendência.</p>` : html`
  <div class="chips" role="group" aria-label="Período">${PERIODS.map(([d, l]) => html`<button data-act="period" data-d="${d}" aria-pressed="${state.period === d}">${l}</button>`)}</div>
  <div class="card">${points.length ? html`<div class="chart"><canvas id="weight-chart" role="img" aria-label="Evolução do peso em ${unit}. Os valores estão na lista de registros abaixo."></canvas></div><p class="legend small muted"><span><i class="line"></i>Tendência</span><span><i class="dot"></i>Pesagem</span></p>` : html`<p class="empty">Nenhum registro neste período.</p>`}</div>
  <dl class="stats two section"><div><dt>Atual</dt><dd>${f(all.at(-1).weight_kg)}</dd></div><div><dt>Tendência</dt><dd>${f(smooth.at(-1).weight_kg)}</dd></div>
    <div><dt>Ritmo em 4 semanas</dt><dd>${pace === null ? '–' : html`${pace > 0 && '+'}${n1(toUnit(pace, unit))} <small class="muted">${unit}/semana</small>`}</dd></div><div><dt>Inicial</dt><dd>${f(all[0].weight_kg)}</dd></div>
    <div><dt>Diferença total</dt><dd>${diff > 0 && '+'}${f(diff)}</dd></div><div><dt>Meta</dt><dd>${targetWeight ? f(targetWeight) : html`<a class="link small" href="#perfil">Definir no Perfil</a>`}</dd></div></dl>
  <p class="small muted" style="margin-top:12px">A tendência suaviza água e sal, que mudam o peso de um dia para o outro.</p>
  ${await goalCard()}
  <section class="section"><h2>Registros</h2><ul class="list">${[...all].reverse().map((w) => html`<li class="swipe"><button class="row" data-act="openWeight" data-kind="weights" data-id="${w.date}"><span class="grow"><span class="title">${long.format(parseDay(w.date))}</span><span class="meta">tendência ${n1(toUnit(byDate.get(w.date), unit))}</span></span><span>${n1(toUnit(w.weight_kg, unit))} ${unit}</span></button></li>`)}</ul></section>`}`;
}
export function afterWeight(root) {
  const c = root.querySelector('#weight-chart');
  if (c) lineChart(c, trend, load('settings').unit, points);
  afterBody(root);
}

export const actions = {
  applyGoal: async (el) => {
    const p = load('profile'); const review = load('goalReview');
    save('profile', { ...p, goals: rescaleGoals(p.goals, Number(el.dataset.kcal)) }); save('goalReview', today());
    await render();
    toast(`Meta alterada para ${n0(Number(el.dataset.kcal))} kcal`, async () => { save('profile', { ...load('profile'), goals: p.goals }); save('goalReview', review); await render(); });
  },
  skipGoal: async () => { save('goalReview', today()); await render(); toast('Uma nova revisão aparece em 7 dias'); },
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
