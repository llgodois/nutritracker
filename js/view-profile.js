import { load, save, exportAll, importAll, clearAll } from './db.js';
import { parseNum, calcGoals, ACTIVITY, toUnit, toKg, today } from './calc.js';
import { html, n1, openSheet, closeSheet, toast, field, select, formError } from './ui.js';
import { render } from './app.js';

const GOALS = [['calories', 'Calorias diárias', 'kcal'], ['carbs', 'Carboidratos', 'g'], ['fat', 'Gordura', 'g'], ['protein', 'Proteína', 'g'], ['water', 'Água', 'ml']];

export async function profileView() {
  const p = load('profile'); const s = load('settings'); const kg = load('currentWeight');
  return html`<header class="top"><h1>${p.name ? `Olá, ${p.name}` : 'Perfil'}</h1></header>
  <form data-form="saveProfile" class="stack" novalidate>
    <h2>Dados pessoais</h2>
    ${field('Nome', 'name', p.name, { hint: 'Opcional' })}
    <div class="two-col">${field('Idade', 'age', p.age, { mode: 'numeric', suffix: 'anos' })}${select('Sexo', 'sex', [['M', 'Masculino'], ['F', 'Feminino']], p.sex)}</div>
    <div class="two-col">${field('Altura', 'height', p.height, { mode: 'numeric', suffix: 'cm' })}
      <div class="field"><span>Peso atual</span><button type="button" class="btn quiet block" data-act="openWeight">${kg ? `${n1(toUnit(kg, s.unit))} ${s.unit}` : 'Registrar'}</button></div></div>
    ${select('Nível de atividade', 'activity', Object.entries(ACTIVITY).map(([k, [l]]) => [k, l]), p.activity)}
    <div class="two-col">${select('Objetivo', 'objective', [['perder', 'Perder peso'], ['manter', 'Manter peso'], ['ganhar', 'Ganhar peso']], p.objective)}
      ${field('Peso alvo', 'targetWeight', p.targetWeight ? n1(toUnit(p.targetWeight, s.unit)) : '', { mode: 'decimal', suffix: s.unit })}</div>
    <h2 style="margin-top:28px">Metas nutricionais</h2>
    ${field('Calorias diárias', 'calories', p.goals.calories, { mode: 'numeric', suffix: 'kcal' })}
    <div class="three-col">${field('Carbs', 'carbs', p.goals.carbs, { mode: 'numeric', suffix: 'g' })}${field('Gordura', 'fat', p.goals.fat, { mode: 'numeric', suffix: 'g' })}${field('Proteína', 'protein', p.goals.protein, { mode: 'numeric', suffix: 'g' })}</div>
    ${field('Água', 'water', p.goals.water, { mode: 'numeric', suffix: 'ml' })}
    <button type="button" class="btn quiet block" data-act="autoGoals">Calcular automaticamente</button>
    <p class="small muted">Usa a fórmula Mifflin-St Jeor com seu nível de atividade e objetivo. É uma estimativa e não substitui orientação de nutricionista.</p>
    <p class="error" role="alert"></p><button class="btn block">Salvar perfil</button>
  </form>
  <section class="section stack"><h2>Configurações</h2>
    <div class="two-col"><label class="field"><span>Unidade de peso</span><select data-change="unit">${['kg', 'lb'].map((u) => html`<option ${u === s.unit && html`selected`}>${u}</option>`)}</select></label>
    <label class="field"><span>Tema</span><select data-change="theme">${[['dark', 'Escuro'], ['light', 'Claro']].map(([v, l]) => html`<option value="${v}" ${v === s.theme && html`selected`}>${l}</option>`)}</select></label></div></section>
  <section class="section stack"><h2>Seus dados</h2><p class="small muted">Tudo fica só neste aparelho. Limpar os dados do navegador apaga os registros, então exporte um backup de vez em quando.</p>
    <div class="row-btns"><button class="btn quiet" data-act="exportData">Exportar JSON</button><button class="btn quiet" data-act="importData">Importar JSON</button></div>
    <input type="file" id="import-file" data-change="importFile" accept="application/json,.json" hidden>
    <button class="btn danger block" data-act="askClear">Limpar todos os dados</button></section>
  <section class="section small muted"><p>Alimentos: TACO, 4ª edição (NEPA/Unicamp), IBGE (POF 2008-2009), tabelas do McDonald's e do Burger King, Open Food Facts (ODbL) e USDA FoodData Central. Exercícios: Free Exercise DB (domínio público) e wger (CC BY-SA).</p></section>`;
}

const readForm = (d) => {
  const { unit } = load('settings'); const old = load('profile');
  const opt = (k) => (d.get(k).trim() ? parseNum(d.get(k)) ?? NaN : null);
  const target = opt('targetWeight');
  const same = old.targetWeight && d.get('targetWeight') === n1(toUnit(old.targetWeight, unit));
  return {
    ...old, name: d.get('name').trim(), age: opt('age'), sex: d.get('sex'), height: opt('height'), activity: d.get('activity'), objective: d.get('objective'),
    targetWeight: same ? old.targetWeight : target === null ? null : toKg(target, unit),
    goals: Object.fromEntries(GOALS.map(([k]) => [k, opt(k)])),
  };
};
const range = (v, a, b) => v >= a && v <= b;

export const actions = {
  autoGoals: (el) => {
    const { form } = el; const p = readForm(new FormData(form)); const kg = load('currentWeight');
    if (!kg) return formError(form, 'Registre seu peso atual para calcular as metas.');
    if (!range(p.age, 15, 100) || !range(p.height, 100, 250)) return formError(form, 'Preencha idade (15 a 100 anos) e altura (100 a 250 cm) para calcular.');
    const g = calcGoals(p, kg);
    for (const [k] of GOALS) form.elements[k].value = g[k];
    formError(form, ''); toast('Metas calculadas. Toque em Salvar perfil para usar.');
  },
  exportData: async () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await exportAll(), null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `nutritracker-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    save('lastExport', today());
    if (location.hash !== '#perfil') { await render(); toast('Backup baixado. Guarde o arquivo fora do celular, como no Drive.'); }
  },
  snoozeBackup: async () => { save('backupSnooze', today()); await render(); },
  importData: () => document.getElementById('import-file').click(),
  askClear: () => openSheet('Limpar todos os dados?', html`<div class="stack"><p>Refeições, pesos, treinos, água, favoritos e metas serão apagados deste aparelho. Não dá para desfazer.</p>
    <button class="btn quiet block" data-act="exportData">Exportar backup antes</button><button class="btn danger block" data-act="clearData">Apagar tudo</button></div>`),
  clearData: async () => { await clearAll(); document.documentElement.dataset.theme = 'dark'; closeSheet(); await render(); toast('Todos os dados foram apagados'); },
  confirmImport: async () => {
    try { await importAll(pending); applyTheme(); closeSheet(); await render(); toast('Backup importado'); } catch (e) { closeSheet(); toast(e.message); }
  },
};
let pending = null;
export const applyTheme = () => {
  const { theme } = load('settings'); document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]').content = theme === 'light' ? '#f2f4f1' : '#1a1a1a';
};

export const changes = {
  unit: async (el) => { save('settings', { ...load('settings'), unit: el.value }); await render(); },
  theme: (el) => { save('settings', { ...load('settings'), theme: el.value }); applyTheme(); },
  importFile: async (el) => {
    const file = el.files[0]; el.value = '';
    if (!file) return;
    try { pending = JSON.parse(await file.text()); } catch { toast('Não foi possível ler o arquivo. Ele precisa ser um JSON exportado pelo app.'); return; }
    openSheet('Importar backup?', html`<div class="stack"><p>Os dados deste aparelho serão substituídos pelos do arquivo ${file.name}.</p><button class="btn block" data-act="confirmImport">Substituir e importar</button></div>`);
  },
};

export const forms = {
  saveProfile: async (d, form) => {
    const p = readForm(d);
    if (p.age !== null && !range(p.age, 10, 120)) return formError(form, 'Confira a idade.');
    if (p.height !== null && !range(p.height, 80, 250)) return formError(form, 'Confira a altura, em centímetros.');
    if (p.targetWeight !== null && !range(p.targetWeight, 20, 400)) return formError(form, 'Confira o peso alvo.');
    if (!range(p.goals.calories, 500, 10000) || GOALS.some(([k]) => !range(p.goals[k], 0, 20000) || p.goals[k] === null)) return formError(form, 'Preencha todas as metas com números. As calorias vão de 500 a 10.000.');
    save('profile', p); await render(); toast('Perfil salvo');
  },
};
