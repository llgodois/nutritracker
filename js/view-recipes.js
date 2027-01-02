// Marmitas (uma panela dividida em porções) e repetição de refeições.
import { db, load, save, uuid } from './db.js';
import { today, addDays, parseNum, recipeServing, sumMeals, parseRecipes } from './calc.js';
import { html, icon, n0, n1, plural, openSheet, closeSheet, toast, field, select, formError } from './ui.js';
import { MEALS, chosenMeal, guessMeal, mealDate, dayLabel, pickFor, actions as food } from './view-food.js';
import { matchIngredient } from './foods.js';
import { render } from './app.js';

const mealName = (k) => MEALS.find(([v]) => v === k)?.[1] ?? 'Outro';
const show = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
const servingRow = (r, n) => ({ food_name: r.name, recipe_id: r.id, servings: n, ...recipeServing(r, n) });

let pasted = []; // receitas coladas, aguardando conferência
let pastedText = '';
let draft = null;
const onSameSheet = () => Boolean(document.querySelector('#sheet [data-form=saveRecipe]'));
const keep = () => { if (!draft.id) save('draftRecipe', draft); }; // edições só valem ao salvar

const asRecipe = () => ({
  portions: parseNum(draft.portions) || 1, cooked_g: parseNum(draft.cooked) || null,
  items: draft.items.map((i) => ({ ...i, grams: parseNum(i.grams) || 0 })),
});
function summary() {
  if (!draft.items.length) return html`<p class="small muted">Some tudo o que vai na receita, inclusive o óleo. O app divide pelas porções.</p>`;
  const s = recipeServing(asRecipe());
  return html`<p class="small muted">Cada porção, com cerca de ${n0(s.quantity_g)} g</p><div class="preview" style="padding-top:4px"><div><b>${n0(s.calories)}</b><span>kcal</span></div><div><b>${n1(s.carbs)}</b><span>Carbs g</span></div><div><b>${n1(s.fat)}</b><span>Gord. g</span></div><div><b>${n1(s.protein)}</b><span>Prot. g</span></div></div>`;
}

function recipeSheet() {
  openSheet(draft.id ? 'Editar receita' : 'Criar receita', html`<form data-form="saveRecipe" class="stack" novalidate>
    ${field('Nome', 'name', draft.name, { hint: 'Por exemplo: Frango com arroz, Pão caseiro' })}
    <div class="two-col">${field('Porções', 'portions', draft.portions, { mode: 'decimal' })}${field('Peso pronto', 'cooked', draft.cooked, { mode: 'decimal', suffix: 'g, opcional' })}</div>
    <p class="small muted">Pão ou bolo: em porções, use o número de fatias. Com o peso pronto, você também registra em gramas.</p><h3>Ingredientes da receita toda</h3>
    ${draft.items.length > 0 && html`<ul class="list">${draft.items.map((i, k) => html`<li class="ing"><span class="title">${i.name}</span><label class="ing-g"><input data-ing="${k}" inputmode="decimal" value="${i.grams}" aria-label="Gramas de ${i.name}"><span class="small muted">g</span></label><button type="button" class="icon-btn" data-act="removeIngredient" data-i="${k}" aria-label="Remover ${i.name}">${icon('close')}</button></li>`)}</ul>`}
    <button type="button" class="btn quiet block" data-act="addIngredient">${icon('plus')}Adicionar ingrediente</button>
    <div id="recipe-sum" aria-live="polite">${summary()}</div>
    <p class="error" role="alert"></p><button class="btn block">Salvar receita</button>
    <button type="button" class="btn danger block" data-act="${draft.id ? 'deleteItem' : 'discardRecipe'}" data-kind="recipes" data-id="${draft.id}">${draft.id ? 'Excluir receita' : 'Descartar'}</button></form>`, { back: 'openRecipes', keepScroll: onSameSheet() });
}

export function onRecipeInput(el) {
  if (el.dataset.ing) draft.items[el.dataset.ing].grams = el.value; else draft[el.name] = el.value;
  keep();
  document.getElementById('recipe-sum').innerHTML = summary();
}

/** Edição de uma marmita já registrada no diário. */
export function servingSheet(m) {
  openSheet(m.food_name, html`<form data-form="saveServing" data-id="${m.id}" class="stack">
    <p class="small muted">Registrado: ${n0(m.calories)} kcal, C ${n1(m.carbs)} g, G ${n1(m.fat)} g, P ${n1(m.protein)} g</p>
    <div class="qty-col">${field('Quantidade', 'servings', show(m.servings), { mode: 'decimal', required: true, auto: true })}
    ${select('Medida', 'unit', [['p', `porções (${n0(m.quantity_g / m.servings)} g cada)`], ['g', 'gramas']], 'p')}</div>
    ${select('Refeição', 'meal', MEALS, m.meal)}<p class="error" role="alert"></p>
    <button class="btn block">Salvar alterações</button>
    <button type="button" class="btn danger block" data-act="deleteItem" data-kind="meals" data-id="${m.id}">Excluir</button></form>`);
}

async function addMeals(rows, message) {
  const ids = rows.map(() => uuid());
  await db.meals.bulkAdd(rows.map((r, i) => ({ ...r, id: ids[i] })));
  closeSheet(); await render();
  toast(message, async () => { await db.meals.bulkDelete(ids); await render(); });
}

export const actions = {
  openRecipes: async () => {
    pickFor(null);
    const list = await db.recipes.orderBy('usedAt').reverse().toArray();
    openSheet('Marmitas e receitas', html`${list.length ? html`<ul class="list">${list.map((r) => { const s = recipeServing(r); return html`<li class="row">
      <button class="grow start" data-act="logRecipe" data-id="${r.id}"><span class="grow"><span class="title">${r.name}</span><span class="meta">${n0(s.calories)} kcal · C ${n0(s.carbs)} · G ${n0(s.fat)} · P ${n0(s.protein)} g</span></span><span class="go">Registrar</span></button>
      <button class="icon-btn" data-act="editRecipe" data-id="${r.id}" aria-label="Editar ${r.name}">${icon('pencil')}</button></li>`; })}</ul>`
      : html`<p class="empty" style="padding-top:8px">Cadastre o que você faz em casa: marmita, pão, bolo, molho. Informe os ingredientes e quantas porções rendeu, e o app calcula o resto.</p>`}
      <button class="btn quiet block" style="margin-top:12px" data-act="newRecipe">${icon('plus')}${load('draftRecipe') ? 'Continuar criação' : 'Criar receita'}</button>
      <button class="btn quiet block" style="margin-top:8px" data-act="openPaste">${icon('repeat')}Colar lista de ingredientes</button>
      ${list.length > 0 && html`<p class="small muted" style="margin-top:12px">Um toque registra 1 porção em ${mealName(guessMeal())}, ${dayLabel(mealDate())}. Dá para ajustar depois no Diário.</p>`}`, { back: 'openAdd' });
  },
  newRecipe: () => { draft = load('draftRecipe') ?? { id: null, name: '', portions: '5', cooked: '', items: [] }; recipeSheet(); },
  editRecipe: async (el) => {
    const r = await db.recipes.get(el.dataset.id);
    if (!r) return;
    draft = { id: r.id, name: r.name, portions: show(r.portions), cooked: show(r.cooked_g), items: r.items.map((i) => ({ ...i, grams: show(i.grams) })) };
    recipeSheet();
  },
  openPaste: () => openSheet('Colar lista', html`<form data-form="pasteRecipes" class="stack"><p class="small muted">Escreva o nome da receita e, embaixo, um ingrediente por linha com os gramas. Para várias receitas, repita.</p>
    <label class="field"><span>Receitas</span><textarea name="text" rows="10" placeholder="Marmita de frango (5 porções)&#10;400 g arroz cozido&#10;500 g frango grelhado">${pastedText}</textarea></label>
    <p class="error" role="alert"></p><button class="btn block">Conferir</button></form>`, { back: 'openRecipes' }),
  savePasted: async () => {
    const rows = pasted.map((r, i) => ({ ...r, id: uuid(), usedAt: Date.now() - i }));
    await db.recipes.bulkAdd(rows); pasted = []; pastedText = '';
    await actions.openRecipes();
    toast(`${plural(rows.length, 'receita salva', 'receitas salvas')}`, async () => { await db.recipes.bulkDelete(rows.map((r) => r.id)); if (document.querySelector('#sheet [data-act=openPaste]')) await actions.openRecipes(); });
  },
  discardRecipe: () => {
    const old = draft; draft = null; save('draftRecipe', null); closeSheet();
    toast('Receita descartada', () => save('draftRecipe', old));
  },
  removeIngredient: (el) => { draft.items.splice(el.dataset.i, 1); keep(); recipeSheet(); },
  backToRecipe: () => recipeSheet(),
  addIngredient: () => {
    pickFor({
      back: 'backToRecipe', label: 'Adicionar à receita',
      add: (f, grams) => {
        const { key, name, calories, carbs, fat, protein, fiber = null, sodium = null } = f;
        draft.items.push({ key, name, calories, carbs, fat, protein, fiber, sodium, grams: show(grams) });
        keep(); recipeSheet();
      },
    });
    return food.openSearch();
  },
  logRecipe: async (el) => {
    const r = await db.recipes.get(el.dataset.id);
    if (!r) return;
    await db.recipes.update(r.id, { usedAt: Date.now() });
    const meal = guessMeal();
    await addMeals([{ ...servingRow(r, 1), date: mealDate(), meal }], `${r.name} em ${mealName(meal)}`);
  },
  openRepeat: async () => {
    const to = mealDate();
    const rows = (await db.meals.where('date').between(addDays(to, -14), addDays(today(), 1)).toArray()).filter((m) => m.date !== to);
    const days = [...new Set(rows.map((m) => m.date))].sort().reverse();
    openSheet('Repetir refeição', html`${days.length === 0 && html`<p class="empty">Ainda não há refeições nos últimos 14 dias para repetir.</p>`}
      ${days.map((d) => { const day = rows.filter((m) => m.date === d); return html`<section><div class="group-head" style="margin-top:12px"><h3>${dayLabel(d)[0].toUpperCase()}${dayLabel(d).slice(1)}</h3><button class="link small" data-act="repeatMeal" data-day="${d}" data-to="${to}">Copiar o dia todo</button></div>
        <ul class="list">${MEALS.map(([k, l]) => { const items = day.filter((m) => m.meal === k); return items.length > 0 && html`<li><button class="row" data-act="repeatMeal" data-day="${d}" data-meal="${k}" data-into="${chosenMeal()}" data-to="${to}"><span class="grow"><span class="title">${l}</span><span class="meta">${items.map((m) => m.food_name).join(', ')}</span></span><span>${n0(sumMeals(items).calories)} kcal</span></button></li>`; })}</ul></section>`; })}`, { back: 'openAdd' });
  },
  repeatMeal: async ({ dataset: { day, meal, to, into } }) => {
    const rows = (await db.meals.where('date').equals(day).toArray()).filter((m) => !meal || m.meal === meal);
    if (!rows.length) return;
    await addMeals(rows.map((m) => ({ ...m, date: to, meal: into || m.meal })), `${plural(rows.length, 'item copiado', 'itens copiados')} para ${dayLabel(to)}`);
  },
};

export const forms = {
  pasteRecipes: async (d, form) => {
    pastedText = d.get('text'); const list = parseRecipes(pastedText); const missing = [];
    if (!list.length) return formError(form, 'Não achei ingredientes com gramas. Escreva, por exemplo: 80 g arroz cozido.');
    pasted = [];
    for (const r of list) {
      const items = [];
      for (const { query, grams } of r.items) {
        const f = await matchIngredient(query);
        if (!f) { missing.push(query); continue; }
        const { key, name, calories, carbs, fat, protein, fiber = null, sodium = null } = f;
        items.push({ key, name, calories, carbs, fat, protein, fiber, sodium, grams });
      }
      if (items.length) pasted.push({ name: r.name, portions: r.portions, cooked_g: null, items });
    }
    if (missing.length) return formError(form, `Não achei na tabela: ${missing.join(', ')}. Troque o nome ou apague a linha.`);
    openSheet('Conferir', html`${pasted.map((r) => { const s = recipeServing(r); return html`<section><div class="group-head"><h3>${r.name}</h3><b>${n0(s.calories)} kcal</b></div>
      <p class="small muted">${r.portions > 1 ? `Cada uma das ${n1(r.portions)} porções: ` : ''}C ${n1(s.carbs)} · G ${n1(s.fat)} · P ${n1(s.protein)} g</p>
      <ul class="small" style="padding:4px 0 0">${r.items.map((i) => html`<li style="display:flex;justify-content:space-between;gap:12px"><span>${i.name}</span><span class="muted">${n1(i.grams)} g</span></li>`)}</ul></section>`; })}
      <button class="btn block" style="margin-top:20px" data-act="savePasted">Salvar ${plural(pasted.length, 'receita', 'receitas')}</button>
      <p class="small muted" style="padding-top:8px">Dá para trocar ingredientes e gramas depois, no lápis.</p>`, { back: 'openPaste' });
  },
  saveRecipe: async (d, form) => {
    const name = draft.name.trim(); const portions = parseNum(draft.portions); const cooked = draft.cooked.trim() ? parseNum(draft.cooked) : null;
    if (!name) return formError(form, 'Dê um nome à receita.');
    if (!(portions > 0 && portions <= 100)) return formError(form, 'Informe quantas porções a receita rende.');
    if (draft.cooked.trim() && !(cooked > 0)) return formError(form, 'Informe o peso pronto em gramas ou deixe vazio.');
    if (!draft.items.length) return formError(form, 'Adicione pelo menos um ingrediente.');
    const items = draft.items.map((i) => ({ ...i, grams: parseNum(i.grams) }));
    const bad = items.find((i) => !(i.grams > 0));
    if (bad) return formError(form, `Informe os gramas de ${bad.name}.`);
    await db.recipes.put({ id: draft.id ?? uuid(), name, portions, cooked_g: cooked, items, usedAt: Date.now() });
    if (!draft.id) save('draftRecipe', null);
    draft = null; toast(`${name} salva nas receitas`);
    await actions.openRecipes();
  },
  saveServing: async (d, form) => {
    const m = await db.meals.get(form.dataset.id); const typed = parseNum(d.get('servings'));
    const n = d.get('unit') === 'g' ? Math.round(((typed * m.servings) / m.quantity_g) * 100) / 100 : typed;
    if (!(n > 0 && n <= 50)) return formError(form, 'Informe uma quantidade maior que zero, de até 50 porções.');
    const k = n / m.servings; const times = (v, dec) => (typeof v === 'number' ? Math.round(v * k * dec) / dec : null);
    await db.meals.put({ ...m, meal: d.get('meal'), servings: n, quantity_g: times(m.quantity_g, 1), calories: times(m.calories, 1), carbs: times(m.carbs, 10), fat: times(m.fat, 10), protein: times(m.protein, 10), fiber: times(m.fiber, 10), sodium: times(m.sodium, 1) });
    closeSheet(); await render(); toast('Registro atualizado');
  },
};
