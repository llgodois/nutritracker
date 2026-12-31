// Medidas corporais, em centímetros.
import { db } from './db.js';
import { today, parseDay, parseNum } from './calc.js';
import { html, n1, openSheet, closeSheet, toast, field, formError } from './ui.js';
import { lineChart } from './charts.js';
import { render, state } from './app.js';

const PARTS = [['cintura', 'Cintura'], ['quadril', 'Quadril'], ['peito', 'Peito'], ['braco', 'Braço'], ['coxa', 'Coxa'], ['panturrilha', 'Panturrilha']];
const long = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const signed = (v) => `${v > 0 ? '+' : ''}${n1(v)}`;
let points = [];

export async function bodySection() {
  const all = await db.measures.orderBy('date').toArray();
  const series = (k) => all.filter((r) => r[k] > 0).map((r) => ({ date: r.date, value: r[k] }));
  const used = PARTS.filter(([k]) => series(k).length);
  points = [];
  if (!used.length) return html`<p class="empty">Anote cintura, braço e outras medidas uma vez por mês. Elas mostram mudanças que a balança não vê.</p>`;
  if (!used.some(([k]) => k === state.part)) state.part = used[0][0];
  points = series(state.part);
  const name = PARTS.find(([k]) => k === state.part)[1];
  return html`<div class="chips" role="group" aria-label="Medida">${used.map(([k, l]) => html`<button data-act="part" data-p="${k}" aria-pressed="${state.part === k}">${l}</button>`)}</div>
  <div class="card"><div class="chart"><canvas id="body-chart" role="img" aria-label="Evolução de ${name} em cm. Os valores estão na lista de registros abaixo."></canvas></div></div>
  <section class="section"><h2>Desde o início</h2><ul class="list">${used.map(([k, l]) => { const s = series(k); return html`<li class="row"><span class="grow">${l}</span><span class="right">${n1(s.at(-1).value)} cm${s.length > 1 && html`<span class="meta">${signed(s.at(-1).value - s[0].value)} cm</span>`}</span></li>`; })}</ul></section>
  <section class="section"><h2>Registros</h2><ul class="list">${[...all].reverse().map((r) => html`<li class="swipe"><button class="row" data-act="openMeasures" data-kind="measures" data-id="${r.date}"><span class="grow"><span class="title">${long.format(parseDay(r.date))}</span><span class="meta">${PARTS.filter(([k]) => r[k] > 0).map(([k, l]) => `${l} ${n1(r[k])}`).join(', ')}</span></span></button></li>`)}</ul></section>`;
}
export function afterBody(root) {
  const c = root.querySelector('#body-chart');
  if (c) lineChart(c, points, 'cm');
}

export const actions = {
  part: (el) => { state.part = el.dataset.p; return render(); },
  bodyTab: (el) => { state.bodyTab = el.dataset.tab; return render(); },
  openMeasures: async (el) => {
    const row = el.dataset.id && await db.measures.get(el.dataset.id);
    openSheet(row ? 'Editar medidas' : 'Registrar medidas', html`<form data-form="saveMeasures" data-old="${row?.date}" class="stack" novalidate>
      <p class="small muted">Preencha só as que você mediu. Meça sempre no mesmo ponto, com o músculo relaxado.</p>
      <div class="two-col">${PARTS.map(([k, l]) => field(l, k, row?.[k] ? n1(row[k]) : '', { mode: 'decimal', suffix: 'cm' }))}</div>
      <label class="field"><span>Data</span><input type="date" name="date" value="${row?.date ?? today()}" max="${today()}" required></label>
      <p class="error" role="alert"></p><button class="btn block">Salvar medidas</button>
      ${row && html`<button type="button" class="btn danger block" data-act="deleteItem" data-kind="measures" data-id="${row.date}">Excluir</button>`}</form>`);
  },
};
export const forms = {
  saveMeasures: async (d, form) => {
    const row = { date: d.get('date') };
    for (const [k, l] of PARTS) {
      const text = d.get(k).trim(); const v = parseNum(text);
      if (text && !(v >= 10 && v <= 250)) return formError(form, `Confira o valor de ${l.toLowerCase()}, em centímetros.`);
      if (text) row[k] = v;
    }
    if (Object.keys(row).length === 1) return formError(form, 'Preencha pelo menos uma medida.');
    if (!row.date || row.date > today()) return formError(form, 'A data não pode estar no futuro.');
    const { old } = form.dataset;
    if (old && old !== row.date) await db.measures.delete(old);
    // Registro novo em dia já medido completa o que existe, sem apagar as outras medidas.
    await db.measures.put(old ? row : { ...await db.measures.get(row.date), ...row });
    closeSheet(); await render(); toast('Medidas registradas');
  },
};
