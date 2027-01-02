// Abas Início e Diário e todo o fluxo de registro de refeições.
import { db, load, save, uuid, rememberFood, addWater } from './db.js';
import { today, addDays, parseDay, parseNum, portion, sumMeals, streak, weekSummary, toUnit, iso, round1 } from './calc.js';
import { html, icon, n0, n1, plural, openSheet, closeSheet, toast, field, select, formError } from './ui.js';
import { searchFoods, localFoods, tableFoods, productFoods, savedFood, findBarcode } from './foods.js';
import { readLabel } from './label-photo.js';
import { scan } from './scanner.js';
import { goalSuggestion } from './view-weight.js';
import { servingSheet } from './view-recipes.js';
import { render, state } from './app.js';

export const MEALS = [['cafe_da_manha', 'Café da manhã'], ['almoco', 'Almoço'], ['lanche', 'Lanche'], ['jantar', 'Jantar'], ['outro', 'Outro']];
let slot = null; // refeição escolhida no Diário; null = decide pelo horário
export const chosenMeal = () => slot;
export const guessMeal = () => { if (slot) return slot; const h = new Date().getHours(); return h < 10 ? 'cafe_da_manha' : h < 15 ? 'almoco' : h < 18 ? 'lanche' : 'jantar'; };
const mealLabel = (k) => MEALS.find(([v]) => v === k)[1];
const pct = (v, goal) => (goal > 0 ? Math.min(100, (v / goal) * 100) : 0);
export const dayLabel = (d) => (d === today() ? 'hoje' : d === addDays(today(), -1) ? 'ontem'
  : new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' }).format(parseDay(d)));

/* ---------- Início ---------- */
/** No máximo um aviso por vez na tela inicial: a revisão da meta vem antes do backup. */
async function notice(now) {
  if ((await goalSuggestion()).due) return html`<a class="card notice" href="#peso"><span class="grow">Há uma sugestão para sua meta de calorias, com base nas últimas 4 semanas.</span><span class="go">Ver</span></a>`;
  const last = load('lastExport'); const snooze = load('backupSnooze');
  if ((last && last > addDays(now, -14)) || (snooze && snooze > addDays(now, -7))) return '';
  const first = (await Promise.all([db.meals, db.weights, db.workouts].map((t) => t.orderBy('date').first()))).map((r) => r?.date).filter(Boolean).sort()[0];
  if (!first || first > addDays(now, -7)) return '';
  return html`<div class="card notice stack"><p>${last ? 'Seu último backup tem mais de 2 semanas.' : 'Seus registros ainda não têm backup.'} <span class="muted">Eles ficam só neste aparelho.</span></p>
    <div class="row-btns"><button class="btn" data-act="exportData">Baixar backup</button><button class="btn quiet" data-act="snoozeBackup">Mais tarde</button></div></div>`;
}

export async function homeView() {
  const now = today();
  const { goals } = load('profile');
  const { unit } = load('settings');
  const weight = load('currentWeight');
  const [meals, week, dates, water, workouts] = await Promise.all([
    db.meals.where('date').equals(now).toArray(), db.meals.where('date').aboveOrEqual(addDays(now, -6)).toArray(),
    db.meals.orderBy('date').uniqueKeys(), db.water.get(now), db.workouts.where('date').equals(now).toArray(),
  ]);
  const t = sumMeals(meals);
  const unknown = meals.filter((m) => typeof m.fiber !== 'number' || typeof m.sodium !== 'number').length;
  const left = goals.calories - t.calories;
  const ml = water?.ml ?? 0;
  const spent = workouts.reduce((s, w) => s + (w.calories ?? 0), 0);
  const s = weekSummary(week, goals.calories, now);
  const run = streak(dates, now);
  const C = 2 * Math.PI * 90;
  const macro = (name, v, goal, c) => html`<div class="card"><span class="name">${name}</span>
    <span class="amt"><b>${n0(v)}</b> / ${n0(goal)} g</span>
    <div class="bar" style="--c:var(--${c})"><i style="width:${pct(v, goal)}%"></i></div></div>`;
  return html`
  <header class="top"><h1>Hoje</h1><span class="muted small">${new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span></header>
  ${await notice(now)}
  <div class="quick">
    <button class="card" data-act="openWeight"><span class="label">Peso</span><br><strong>${weight ? `${n1(toUnit(weight, unit))} ${unit}` : 'Registrar'}</strong></button>
    <div class="card">
      <div class="water"><button class="water-btn" data-act="openWater"><span class="label">Água (ml)</span><br><strong>${n0(ml)}</strong> <small class="muted">/ ${n0(goals.water)}</small></button>
      <span class="row-btns">${[200, 300].map((v) => html`<button class="add" data-act="water" data-ml="${v}" aria-label="Adicionar ${v} ml de água">+${v}</button>`)}</span></div>
      <div class="bar" style="--c:var(--water)"><i style="width:${pct(ml, goals.water)}%"></i></div>
    </div>
  </div>
  <section class="card hero" aria-label="Calorias de hoje">
    <div class="side"><strong>${n0(t.calories)}</strong><span>consumidas</span></div>
    <div class="ring ${left < 0 && 'over'}"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="90"/>
      <circle class="val" cx="100" cy="100" r="90" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct(t.calories, goals.calories) / 100)}" ${t.calories === 0 && html`style="display:none"`}/></svg>
      <div><b>${n0(Math.abs(left))}</b><span class="muted">${left < 0 ? 'kcal acima' : 'kcal restantes'}</span></div></div>
    <div class="side"><strong>${n0(spent)}</strong><span>queimadas</span></div>
  </section>
  <div class="macros">${macro('Carboidratos', t.carbs, goals.carbs, 'carbs')}${macro('Gordura', t.fat, goals.fat, 'fat')}${macro('Proteína', t.protein, goals.protein, 'protein')}</div>
  ${meals.length > 0 && html`<dl class="extra small"><div><dt>Fibras</dt><dd><b>${n0(t.fiber)}</b> de 25 g ou mais</dd></div><div><dt>Sódio</dt><dd><b>${n0(t.sodium)}</b> de até 2.000 mg</dd></div>
    ${unknown > 0 && html`<p class="muted">${unknown === 1 ? 'Falta esse dado em 1 item' : `Falta esse dado em ${unknown} itens`} de hoje, então o total pode ser maior.</p>`}</dl>`}
  <section class="section"><h2>Últimos 7 dias</h2><dl class="stats">
    <div><dt>Média diária</dt><dd>${s.days ? html`${n0(s.average)} <small class="muted">kcal</small>` : '–'}</dd></div>
    <div><dt>Na meta</dt><dd>${s.days ? html`${s.onTarget} <small class="muted">de ${plural(s.days, 'dia', 'dias')}</small>` : '–'}</dd></div>
    <div><dt>Sequência</dt><dd>${run} <small class="muted">${run === 1 ? 'dia' : 'dias'}</small></dd></div></dl>
    <p class="small muted" style="margin-top:8px">${s.days ? 'Na meta: até 10% acima ou abaixo das calorias do dia.' : 'Registre uma refeição para ver sua média.'}</p>
  </section>
  ${fastingCard()}`;
}

/* ---------- Jejum ---------- */
const clock = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min`; };
const time = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
function fastingCard() {
  const f = load('fasting');
  const chips = html`<div class="chips" role="group" aria-label="Meta de jejum">${[16, 18, 20].map((h) => html`<button data-act="fastGoal" data-h="${h}" aria-pressed="${f.goal === h}">${h} horas</button>`)}</div>`;
  if (!f.start) return html`<section class="section"><h2>Jejum intermitente</h2>${chips}
    ${f.last && html`<p class="small muted" style="margin-bottom:12px">Último jejum: ${clock(f.last.ms)}, meta de ${f.last.goal} horas.</p>`}
    <button class="btn quiet block" data-act="fastStart">Começar jejum agora</button></section>`;
  const el = Date.now() - f.start; const goal = f.goal * 36e5;
  return html`<section class="section" id="fasting"><h2>Jejum intermitente</h2>${chips}
    <p class="fast-time">${clock(el)}</p><div class="bar" style="--c:var(--accent);margin:6px 0"><i style="width:${pct(el, goal)}%"></i></div>
    <p class="small muted">${el >= goal ? `Meta de ${f.goal} horas cumprida.` : `Faltam ${clock(goal - el + 59999)}. Termina ${time.format(f.start + goal)}.`} Início: ${time.format(f.start)}.</p>
    <div class="row-btns" style="margin-top:12px"><button class="btn quiet" data-act="fastEdit">Ajustar início</button><button class="btn" data-act="fastStop">Encerrar jejum</button></div></section>`;
}
export function tickFasting() {
  const el = document.getElementById('fasting');
  if (el) el.outerHTML = fastingCard();
}

/* ---------- Diário ---------- */
export async function diaryView() {
  const day = state.day;
  const { goals } = load('profile');
  const from = addDays(day < addDays(today(), -29) ? day : today(), day < addDays(today(), -29) ? -15 : -29);
  const strip = Array.from({ length: 30 }, (_, i) => addDays(from, i));
  const [meals, logged] = await Promise.all([
    db.meals.where('date').equals(day).toArray(), db.meals.where('date').between(strip[0], strip.at(-1), true, true).uniqueKeys(),
  ]);
  const has = new Set(logged);
  const wd = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
  const t = sumMeals(meals);
  return html`
  <header class="top"><h1>Diário</h1><input type="date" data-change="pickDay" value="${day}" max="${today()}" aria-label="Ir para a data" style="width:auto"></header>
  <div class="days" role="group" aria-label="Escolher dia">${strip.map((d) => html`<button data-act="day" data-day="${d}" class="${has.has(d) && 'has'}" aria-pressed="${d === day}" aria-label="${dayLabel(d)}${has.has(d) ? ', com registros' : ''}">${wd.format(parseDay(d)).replace('.', '')}<b>${parseDay(d).getDate()}</b><i class="dot"></i></button>`)}</div>
  ${MEALS.map(([k, label]) => {
    const items = meals.filter((m) => m.meal === k); const s = sumMeals(items);
    return (items.length > 0 || k !== 'outro') && html`<section class="meal"><div class="group-head"><h2>${label}</h2>${items.length > 0 && html`<b>${n0(s.calories)} kcal</b>`}</div>
    ${items.length > 0 && html`<p class="small muted">C ${n0(s.carbs)} g · G ${n0(s.fat)} g · P ${n0(s.protein)} g</p>`}
    ${items.length > 0 && html`<ul class="list">${items.map((m) => html`<li class="swipe"><button class="row" data-act="editMeal" data-kind="meals" data-id="${m.id}">
      <span class="grow"><span class="title">${m.food_name}</span><span class="meta">${m.servings ? `${n1(m.servings)} ${m.servings === 1 ? 'porção' : 'porções'}` : m.quantity_g ? unitLabel(m) : 'Entrada rápida'}</span></span><span>${n0(m.calories)} kcal</span></button></li>`)}</ul>`}
    <p class="links"><button class="link" data-act="addTo" data-meal="${k}" aria-label="Adicionar em ${label}">Adicionar</button>${items.length > 0 && day !== today() && html`<button class="link" data-act="repeatMeal" data-day="${day}" data-meal="${k}" data-to="${today()}">Copiar para hoje</button>`}</p></section>`;
  })}
  ${meals.length > 0 && html`<footer class="card day-total"><div><b>Total do dia</b><br><span class="small muted">C ${n0(t.carbs)} g · G ${n0(t.fat)} g · P ${n0(t.protein)} g</span></div>
    <div class="right"><b>${n0(t.calories)} kcal</b><br><span class="small muted">de ${n0(goals.calories)}</span></div></footer>`}`;
}
export function afterDiary(root) {
  const strip = root.querySelector('.days'); const on = strip.querySelector('[aria-pressed=true]');
  if (on) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + 24;
}

/* ---------- Registro ---------- */
let current = null; // alimento aberto no painel de quantidade
let target = null; // quem recebe o alimento: null é o diário; a tela de marmita passa { back, label, add }
export const pickFor = (t) => { target = t; };
const unitLabel = (m) => (m.per_unit ? `${n1(m.measure_qty)} ${m.measure_qty > 1 ? 'unidades' : 'unidade'}` : m.measure ? `${n1(m.measure_qty)} × ${m.measure} (${n1(m.quantity_g)} g)` : `${n1(m.quantity_g)} g`);
/** Quantidade do formulário em gramas; a unidade escolhida é o índice da medida caseira. */
function readQty(form) {
  const qty = parseNum(form.elements.qty.value); const unit = current.measures?.[current.per ? 0 : form.elements.unit?.value];
  return { qty, unit, grams: qty === null ? 0 : round1(qty * (unit ? unit[1] : 1)) };
}
let shown = new Map(); // resultados na tela, por chave
let timer; let abort; let searchTurn = 0;
export const mealDate = () => (location.hash === '#diario' ? state.day : today());

/** Lanche pronto se conta em unidades: a lista e a tela de quantidade partem de 1 unidade. */
const byUnit = (f) => /^(lanche|rede):/.test(f.key ?? '');
const foodRow = (f) => {
  shown.set(f.key, f); const v = byUnit(f) ? portion(f, f.measures[0][1]) : f;
  return html`<li><button class="row" data-act="pickFood" data-key="${f.key}"><span class="grow"><span class="title">${f.name}</span>
  <span class="meta">${f.brand && `${f.brand} · `}C ${n1(v.carbs)} · G ${n1(v.fat)} · P ${n1(v.protein)} g</span></span>
  ${f.favorite && html`<span class="star" aria-pressed="true" title="Favorito">${icon('star')}</span>`}<span class="right">${n0(v.calories)}<span class="meta">${byUnit(f) ? 'kcal cada' : 'kcal/100 g'}</span></span></button></li>`;
};

async function showLocal(box, q) {
  const mine = ++searchTurn; const none = { foods: [], similar: false };
  const [list, table, products] = await Promise.all([localFoods(q),
    ...(q.length > 1 ? [tableFoods(q).catch(() => none), productFoods(q).catch(() => [])] : [none, []])]);
  if (mine !== searchTurn) return 0; // chegou uma busca mais nova
  const saved = new Set(list.map((f) => f.key)); const isNew = (f) => !saved.has(f.key); const usable = (f) => !(target && f.per); // receita soma gramas: lanche por unidade não entra
  const fav = list.filter((f) => f.favorite && usable(f)); const rest = list.filter((f) => !f.favorite && usable(f));
  const group = (title, foods) => foods.length > 0 && html`<h3 style="margin-top:12px">${title}</h3><ul class="list">${foods.map(foodRow)}</ul>`;
  const base = table.foods.filter((f) => isNew(f) && usable(f)); const goods = products.filter(isNew);
  box.innerHTML = html`${group('Favoritos', fav)}${group('Recentes', rest)}
    ${table.similar ? html`${group('Produtos', goods)}${group(goods.length || list.length ? 'Parecidos' : `Não achei “${q}”. Parecidos`, base)}`
      : html`${group('Comidas e lanches', q.length > 2 && goods.length ? base.slice(0, 12) : base)}${group('Produtos', goods)}`}
    ${!list.length && !q && html`<p class="empty">Digite o nome, por exemplo “arroz cozido”, ou o produto e a marca, como “requeijão vigor”. Os alimentos que você usar ficam salvos aqui.</p>`}`;
  return products.length;
}

export async function onFoodSearch(input) {
  const q = input.value.trim(); const local = document.getElementById('local'); const box = document.getElementById('remote');
  clearTimeout(timer); abort?.abort(); box.innerHTML = '';
  const known = await showLocal(local, q);
  // A busca online só completa quando a lista embutida tem pouco a mostrar.
  if (q.length < 3 || known > 4 || !input.isConnected || input.value.trim() !== q) return;
  box.innerHTML = html`<p class="muted" role="status">Buscando mais produtos…</p>`;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    abort = new AbortController(); const mine = abort;
    try {
      const { foods, failed } = await searchFoods(q, mine.signal);
      if (mine.signal.aborted || !box.isConnected) return;
      const fresh = foods.filter((f) => !shown.has(f.key));
      box.innerHTML = fresh.length ? html`<h3 style="margin-top:12px">Mais produtos, da internet</h3><ul class="list">${fresh.map(foodRow)}</ul>`
        : local.querySelector('.row') ? ''
          : failed ? html`<p class="empty">A busca online não respondeu. Verifique a conexão ou tente de novo em um minuto.</p>`
            : html`<p class="empty">Nada encontrado para “${q}”. Tente outro nome, fotografe o rótulo ou, se for feito em casa, monte a receita.</p>`;
    } catch { /* busca substituída por outra */ }
  }, 500);
}

// Campos do rótulo: [chave, nome, unidade, opcional]
const LABEL = [['calories', 'Calorias', 'kcal'], ['carbs', 'Carboidratos', 'g'], ['fat', 'Gorduras totais', 'g'], ['protein', 'Proteínas', 'g'], ['fiber', 'Fibras', 'g', true], ['sodium', 'Sódio', 'mg', true]];
let customFood = {}; // alimento sendo criado ou corrigido
const plain = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
function customSheet(note, photo) {
  const f = customFood;
  openSheet(f.key ? 'Corrigir alimento' : 'Criar alimento', html`<form data-form="saveCustomFood" class="stack" novalidate>
    ${photo && html`<div class="label-photo"></div>`}${note && html`<p role="status">${note}</p>`}
    ${field('Nome', 'name', f.name ?? '', { auto: !photo && !f.key })}${field('Marca', 'brand', f.brand ?? '', { hint: 'Opcional' })}
    ${field('Valores para', 'base', plain(f.base ?? (photo ? null : 100)), { mode: 'decimal', suffix: 'g ou ml', hint: '100, ou o tamanho da porção do rótulo' })}
    <div class="two-col">${LABEL.map(([k, l, u, optional]) => field(l, k, plain(f[k]), { mode: 'decimal', suffix: optional ? `${u}, opcional` : u }))}</div>
    <p class="error" role="alert"></p><button class="btn block">${f.key ? 'Salvar e escolher quantidade' : 'Criar e escolher quantidade'}</button></form>`, { back: target ? target.back : 'openSearch' });
  if (photo) document.querySelector('.label-photo').append(photo);
}

export const changes = {
  labelPhoto: async (el) => {
    const file = el.files[0]; const mine = customFood;
    if (!file) return;
    openSheet('Lendo o rótulo', html`<div class="stack"><div class="label-photo"></div><p role="status" id="label-step">Abrindo a foto…</p><div class="bar" style="--c:var(--accent)"><i style="width:0"></i></div></div>`, { back: 'openLabel' });
    const step = document.getElementById('label-step'); const bar = step.nextElementSibling.firstElementChild;
    const alive = () => step.isConnected;
    try {
      const { label, photo } = await readLabel(file, {
        alive, onPhoto: (c) => step.previousElementSibling.append(c),
        onStep: (text, p) => { step.textContent = text; bar.style.width = `${Math.round(p * 100)}%`; },
      });
      if (!alive() || mine !== customFood) return;
      if (label.found < 2) throw new Error('Não consegui ler a tabela nessa foto. Tente mais de perto, com boa luz e só a tabela no quadro.');
      const { ok, found, ...values } = label;
      customFood = { ...mine, ...values };
      const missing = [...LABEL.filter(([k, , , optional]) => !optional && values[k] === null).map(([, l]) => l.toLowerCase()), ...(values.base ? [] : ['tamanho da porção'])];
      customSheet(missing.length ? `Não consegui ler: ${missing.join(', ')}. Complete e confira o resto com a embalagem.`
        : ok ? 'Li todos os valores e a conta das calorias fecha. Dê um nome e confira com a embalagem.'
          : 'Atenção: as calorias lidas não batem com os nutrientes. Algum número deve estar errado; confira cada um.', photo);
    } catch (e) {
      if (!alive()) return;
      bar.parentElement.remove();
      step.innerHTML = html`${e.message}<span class="stack" style="display:block;margin-top:16px"><button class="btn block" data-act="openLabel" ${mine.barcode && html`data-code="${mine.barcode}"`}>Tentar outra foto</button><button class="btn quiet block" data-act="openCustomFood">Digitar os valores</button></span>`;
    }
  },
};

function foodSheet() {
  const f = current; const m = f.editing;
  const saved = m?.measure ? f.measures?.findIndex(([l]) => l === m.measure) ?? -1 : !m && byUnit(f) ? 0 : -1;
  const qty = saved >= 0 ? m?.measure_qty ?? 1 : m?.quantity_g ?? 100;
  openSheet(f.name, html`<form data-form="saveMeal" class="stack">
    <div style="display:flex;align-items:center;gap:12px"><p class="grow small muted">${f.brand && html`${f.brand}<br>`}${f.per ? 'Por unidade' : 'Por 100 g'}: ${n0(f.calories)} kcal, C ${n1(f.carbs)} g, G ${n1(f.fat)} g, P ${n1(f.protein)} g${f.fiber !== null && f.fiber !== undefined && `, fibras ${n1(f.fiber)} g`}${typeof f.sodium === 'number' && `, sódio ${n0(f.sodium)} mg`}${f.source && html`<br>Fonte: ${f.source}`}${f.source === 'Open Food Facts' && ', cadastro feito por voluntários. Confira com a embalagem.'}${(f.custom || f.source === 'Open Food Facts') && !f.editing && html`<br><button type="button" class="link" data-act="editCustomFood">Corrigir dados</button>`}</p>
    ${f.key && html`<button type="button" class="icon-btn star" data-act="favorite" aria-pressed="${Boolean(f.favorite)}" aria-label="Favorito">${icon('star')}</button>`}</div>
    <div class="${f.measures && !f.per && 'qty-col'}">${field('Quantidade', 'qty', n1(qty).replace(/\./g, ''), { mode: 'decimal', suffix: f.per ? 'unidades' : f.measures ? '' : 'gramas', required: true, auto: true })}
    ${f.measures && !f.per && html`<label class="field"><span>Medida</span><select name="unit"><option value="g">gramas</option>${f.measures.map(([l, g], i) => html`<option value="${i}" ${i === saved && html`selected`}>${l} (${n1(g)} g)</option>`)}</select></label>`}</div>
    <div class="preview" id="preview" aria-live="polite">${preview(m?.quantity_g ?? (byUnit(f) ? f.measures[0][1] : 100))}</div>
    ${!target && select('Refeição', 'meal', MEALS, m?.meal ?? guessMeal())}
    ${f.suspect && html`<p class="small" role="status">Atenção: as calorias deste cadastro não batem com os nutrientes. Confira na embalagem e use “Corrigir dados”.</p>`}
    <p class="error" role="alert"></p>
    <button class="btn block">${m ? 'Salvar alterações' : target ? target.label : 'Adicionar ao diário'}</button>
    ${m && html`<button type="button" class="btn danger block" data-act="deleteItem" data-kind="meals" data-id="${m.id}">Excluir</button>`}
  </form>`, m ? {} : { back: 'openSearch' });
}
const preview = (g) => { const p = portion(current, g); return html`<div><b>${n0(p.calories)}</b><span>kcal</span></div><div><b>${n1(p.carbs)}</b><span>Carbs g</span></div><div><b>${n1(p.fat)}</b><span>Gord. g</span></div><div><b>${n1(p.protein)}</b><span>Prot. g</span></div>`; };
export const onQty = (input) => { const { grams } = readQty(input.form); document.getElementById('preview').innerHTML = preview(grams > 0 ? grams : 0); };
/** Trocar a medida recomeça em 1 colher, 1 concha...; voltar para gramas começa em 100. */
export const onUnit = (el) => { el.form.elements.qty.value = el.value === 'g' ? 100 : 1; onQty(el); };

function quickSheet(m) {
  openSheet(m ? 'Editar entrada' : 'Entrada rápida', html`<form data-form="saveQuick" data-id="${m?.id}" class="stack">
    ${field('Nome', 'name', m?.food_name, { required: true, auto: true })}
    ${field('Calorias', 'calories', m?.calories, { mode: 'decimal', suffix: 'kcal', required: true })}
    <div class="three-col">${field('Carbs', 'carbs', m && n1(m.carbs), { mode: 'decimal', suffix: 'g' })}${field('Gordura', 'fat', m && n1(m.fat), { mode: 'decimal', suffix: 'g' })}${field('Proteína', 'protein', m && n1(m.protein), { mode: 'decimal', suffix: 'g' })}</div>
    ${select('Refeição', 'meal', MEALS, m?.meal ?? guessMeal())}<p class="error" role="alert"></p>
    <button class="btn block">${m ? 'Salvar alterações' : 'Adicionar ao diário'}</button>
    ${m && html`<button type="button" class="btn danger block" data-act="deleteItem" data-kind="meals" data-id="${m.id}">Excluir</button>`}</form>`, m ? {} : { back: 'openAdd' });
}

/** Lê calorias e macros de um formulário; macros vazios valem zero. */
function readMacros(d) {
  const r = {};
  for (const k of ['calories', 'carbs', 'fat', 'protein']) {
    const raw = d.get(k); const v = raw.trim() ? parseNum(raw) : k === 'calories' ? null : 0;
    if (v === null || v < 0) return null;
    r[k] = k === 'calories' ? Math.round(v) : round1(v);
  }
  return r;
}

export const actions = {
  addTo: (el) => { target = null; slot = el.dataset.meal; return actions.openSearch(); },
  openAdd: (el) => { target = null; if (el?.id === 'fab') slot = null; openSheet(slot ? `Adicionar: ${mealLabel(slot)}` : 'Registrar refeição', html`<ul class="list">
    ${[['openRecipes', 'box', 'Marmitas e receitas', 'Comida que você faz, em um toque'], ['openRepeat', 'repeat', 'Repetir refeição', 'Copie o que você já comeu'], ['openSearch', 'search', 'Buscar alimento', 'Comida caseira e produtos, pelo nome'], ['openBarcode', 'barcode', 'Código de barras', 'Aponte a câmera para a embalagem'], ['openLabel', 'camera', 'Fotografar rótulo', 'O app lê a tabela nutricional'], ['openQuick', 'bolt', 'Entrada rápida', 'Informe as calorias direto']].map(([a, i, t, d]) => html`<li><button class="row opt" data-act="${a}">${icon(i)}<span class="grow"><span class="title">${t}</span><span class="meta">${d}</span></span></button></li>`)}</ul>
    <p class="small muted" style="padding-top:12px">Data do registro: ${dayLabel(mealDate())}</p>`); },
  openSearch: async () => {
    shown = new Map();
    openSheet(slot && !target ? `Adicionar: ${mealLabel(slot)}` : 'Buscar alimento', html`<input type="search" data-input="foodSearch" placeholder="Ex.: feijão cozido" aria-label="Nome do alimento" autocomplete="off" enterkeyhint="search" autofocus>
      <p class="links"><button class="link" data-act="openLabel">Fotografar rótulo</button><button class="link" data-act="openBarcode">Código de barras</button><button class="link" data-act="openCustomFood">Digitar</button>${!target && html`<button class="link" data-act="openRecipes">Receita caseira</button>`}</p><div id="local"></div><div id="remote"></div>`, { back: target ? target.back : 'openAdd' });
    await showLocal(document.getElementById('local'), '');
  },
  openCustomFood: () => { customFood = {}; customSheet(); },
  editCustomFood: () => { const f = current; customFood = { ...f, base: 100 }; customSheet(); },
  openLabel: (el) => {
    customFood = { barcode: el.dataset.code ?? null };
    openSheet('Fotografar rótulo', html`<div class="stack"><p>Tire a foto <b>de perto, reta e sem reflexo</b>, enquadrando só a tabela nutricional.</p>
      <label class="btn block file">${icon('camera')}Tirar ou escolher foto<input type="file" accept="image/*" data-change="labelPhoto"></label>
      <p class="small muted">A leitura é feita no celular e a foto não sai dele. No primeiro uso, o app baixa cerca de 22 MB; prefira o Wi-Fi.</p></div>`, { back: target ? target.back : 'openAdd' });
  },
  openBarcode: async () => {
    openSheet('Código de barras', html`<form data-form="barcode" class="stack">
      <div class="scan"><video playsinline muted aria-label="Imagem da câmera"></video><p role="status">Abrindo a câmera…</p></div>
      ${field('Ou digite o número', 'code', '', { mode: 'numeric', required: true, hint: 'De 8 a 14 dígitos, sem espaços' })}
      <p class="error" role="alert"></p><button class="btn block">Buscar produto</button></form>`, { back: target ? target.back : 'openAdd' });
    const box = document.querySelector('#sheet .scan'); const video = box.querySelector('video'); const status = box.querySelector('p');
    video.addEventListener('playing', () => { status.textContent = 'Aponte para o código de barras da embalagem'; }, { once: true });
    try {
      const code = await scan(video);
      if (!code || !box.isConnected) return;
      const { form } = document.querySelector('#sheet [name=code]');
      form.elements.code.value = code; navigator.vibrate?.(60);
      box.innerHTML = html`<button type="button" class="btn quiet" data-act="openBarcode">${icon('barcode')}Ler outro código</button>`; box.classList.add('off');
      form.requestSubmit();
    } catch (e) { if (box.isConnected) { box.innerHTML = html`<p class="small">${e.message}</p>`; box.classList.add('off'); } }
  },
  openQuick: () => quickSheet(),
  pickFood: async (el) => { current = { ...(await savedFood(el.dataset.key) ?? shown.get(el.dataset.key)) }; foodSheet(); },
  favorite: async (el) => {
    current.favorite = !current.favorite;
    const { editing, ...food } = current;
    await rememberFood(food);
    el.setAttribute('aria-pressed', current.favorite);
    toast(current.favorite ? 'Salvo nos favoritos' : 'Removido dos favoritos');
  },
  editMeal: async (el) => {
    const m = await db.meals.get(el.dataset.id);
    if (!m) return;
    target = null;
    if (m.servings) { servingSheet(m); return; }
    if (!m.quantity_g) { quickSheet(m); return; }
    const food = m.food_key && await savedFood(m.food_key);
    const k = 100 / m.quantity_g; // sem o alimento em cache, reconstrói os valores por 100 g
    current = food ? { ...food } : { name: m.food_name, calories: m.calories * k, carbs: m.carbs * k, fat: m.fat * k, protein: m.protein * k,
      fiber: typeof m.fiber === 'number' ? m.fiber * k : null, sodium: typeof m.sodium === 'number' ? m.sodium * k : null };
    current.editing = m; foodSheet();
  },
  day: (el) => { state.day = el.dataset.day; return render(); },
  water: async (el) => {
    const ml = Number(el.dataset.ml); const date = today();
    await addWater(date, ml); await render();
    toast(`${ml} ml de água adicionados`, async () => { await addWater(date, -ml); await render(); });
  },
  openWater: async () => openSheet('Água de hoje', html`<form data-form="saveWater" class="stack">${field('Total bebido', 'ml', (await db.water.get(today()))?.ml ?? 0, { mode: 'numeric', suffix: 'ml', required: true, auto: true })}<p class="error" role="alert"></p><button class="btn block">Salvar total</button></form>`),
  fastGoal: (el) => { save('fasting', { ...load('fasting'), goal: Number(el.dataset.h) }); return render(); },
  fastStart: () => { save('fasting', { ...load('fasting'), start: Date.now() }); return render(); },
  fastStop: async () => {
    const f = load('fasting');
    save('fasting', { ...f, start: null, last: { ms: Date.now() - f.start, goal: f.goal } }); await render();
    toast(`Jejum encerrado: ${clock(Date.now() - f.start)}`, async () => { save('fasting', f); await render(); });
  },
  fastEdit: () => {
    const d = new Date(load('fasting').start);
    openSheet('Início do jejum', html`<form data-form="saveFast" class="stack">${field('Começou em', 'start', `${iso(d)}T${d.toTimeString().slice(0, 5)}`, { type: 'datetime-local', required: true })}<p class="error" role="alert"></p><button class="btn block">Salvar início</button></form>`);
  },
};

export const forms = {
  barcode: async (d, form) => {
    const code = d.get('code').replace(/\D/g, '');
    if (code.length < 8 || code.length > 14) return formError(form, 'O código precisa ter de 8 a 14 dígitos.');
    const btn = form.querySelector('.btn'); btn.disabled = true; btn.textContent = 'Buscando…';
    try {
      const food = await findBarcode(code);
      if (!form.isConnected) return;
      if (food) { current = { ...food }; foodSheet(); return; }
      formError(form, 'Produto não encontrado ou sem tabela nutricional.');
      form.querySelector('.scan').innerHTML = html`<button type="button" class="btn block" data-act="openLabel" data-code="${code}">${icon('camera')}Fotografar o rótulo deste produto</button>`; form.querySelector('.scan').classList.add('off');
    } catch { if (form.isConnected) formError(form, 'O Open Food Facts não respondeu. Verifique a conexão e tente de novo.'); }
    btn.disabled = false; btn.textContent = 'Buscar produto';
  },
  saveMeal: async (d, form) => {
    const { qty, unit, grams: g } = readQty(form);
    if (!(g > 0 && g <= 10000)) return formError(form, 'Informe uma quantidade maior que zero, de até 10.000 gramas.');
    const { editing, ...food } = current; const measure = unit ? { measure: unit[0], measure_qty: qty } : { measure: null, measure_qty: null };
    if (target) { if (food.key) await rememberFood(food); target.add(food, g); return; }
    await db.meals.put({ ...editing, id: editing?.id ?? uuid(), date: editing?.date ?? mealDate(), meal: d.get('meal'), food_name: food.name, food_key: food.key ?? null, quantity_g: g, per_unit: Boolean(food.per), ...measure, ...portion(food, g) });
    if (food.key) await rememberFood(food);
    closeSheet(); await render(); toast(editing ? 'Registro atualizado' : `${food.name} adicionado`);
  },
  saveQuick: async (d, form) => {
    const v = readMacros(d); const name = d.get('name').trim();
    if (!name || !v) return formError(form, 'Preencha o nome e use só números nas calorias e nos macros.');
    const old = form.dataset.id && await db.meals.get(form.dataset.id);
    await db.meals.put({ id: old?.id ?? uuid(), date: old?.date ?? mealDate(), meal: d.get('meal'), food_name: name, quantity_g: null, ...v });
    closeSheet(); await render(); toast(old ? 'Registro atualizado' : `${name} adicionado`);
  },
  saveCustomFood: async (d, form) => {
    const name = d.get('name').trim(); const base = parseNum(d.get('base')); const v = {};
    if (!name) return formError(form, 'Dê um nome ao alimento.');
    if (!(base > 0 && base <= 2000)) return formError(form, 'Informe a quantos gramas ou ml os valores se referem.');
    for (const [k, l, , optional] of LABEL) {
      const raw = d.get(k).trim(); const n = raw ? parseNum(raw) : null;
      if (raw ? !(n >= 0) : !optional) return formError(form, `Preencha ${l.toLowerCase()} com um número. Se o rótulo não mostra, use 0.`);
      v[k] = n === null ? null : k === 'calories' || k === 'sodium' ? Math.round((n * 100) / base) : round1((n * 100) / base);
    }
    if (v.calories > 950 || v.carbs + v.fat + v.protein > 106) return formError(form, 'Os valores passam do possível para essa quantidade. Confira os gramas da porção.');
    const old = customFood; const measures = base !== 100 ? [['porção', base]] : old.measures;
    current = await rememberFood({ key: old.key ?? `custom:${uuid()}`, name, brand: d.get('brand').trim(), ...v, custom: true, ...(old.barcode && { barcode: old.barcode }), ...(measures && { measures }) });
    foodSheet();
  },
  saveWater: async (d, form) => {
    const ml = parseNum(d.get('ml'));
    if (ml === null || ml < 0 || ml > 20000) return formError(form, 'Informe um valor entre 0 e 20.000 ml.');
    await db.water.put({ date: today(), ml: Math.round(ml) }); closeSheet(); await render();
  },
  saveFast: async (d, form) => {
    const start = new Date(d.get('start')).getTime();
    if (!(start <= Date.now())) return formError(form, 'O início não pode estar no futuro.');
    save('fasting', { ...load('fasting'), start }); closeSheet(); await render();
  },
};
