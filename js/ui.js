// HTML com escape automático, formatação pt-BR, painel deslizante e avisos.
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const out = (v) => {
  if (v === null || v === undefined || v === false) return '';
  if (Array.isArray(v)) return v.map(out).join('');
  return v instanceof Safe ? v.s : String(v).replace(/[&<>"']/g, (c) => ESC[c]);
};
export const html = (parts, ...vals) => new Safe(parts.reduce((s, p, i) => s + p + (i < vals.length ? out(vals[i]) : ''), ''));

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const n0 = (n) => nf0.format(n);
export const n1 = (n) => nf1.format(n);
export const plural = (n, one, many) => `${n0(n)} ${n === 1 ? one : many}`;

const P = {
  home: '<path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  scale: '<rect x="3" y="4" width="18" height="17" rx="4"/><path d="M8 11a5 5 0 0 1 8 0zM12 11l1.5-2.5"/>',
  dumbbell: '<path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4-6.5 8-6.5s7 2 8 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  barcode: '<path d="M4 6v12M7 6v12M11 6v12M14 6v12M17 6v12M20 6v12"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
  star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.700l5.9-.8z"/>',
  drop: '<path d="M12 3.500c4 4.7 6 7.7 6 10.500a6 6 0 0 1-12 0c0-2.8 2-5.8 6-10.500z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',
  pencil: '<path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19z"/>',
  box: '<path d="M3 9h18l-1.5 9a2 2 0 0 1-2 1.700H6.500a2 2 0 0 1-2-1.700zM2.5 9l2-4h15l2 4M12 9v10"/>',
  repeat: '<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>',
  check: '<path d="M5 12.5 10 17.5 19.5 7"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.500c0 3 1.5 4.5 3.5 4.500M16 6h3.500c0 3-1.5 4.5-3.5 4.500M12 14v4M8.5 20h7"/>',
};
export const icon = (name, cls = '') => new Safe(`<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name]}</svg>`);

const dlg = () => document.getElementById('sheet');
export function openSheet(title, body, { back, keepScroll } = {}) {
  const d = dlg(); const scroll = keepScroll ? d.querySelector('.sheet-body')?.scrollTop ?? 0 : 0;
  d.innerHTML = html`<header class="sheet-head">
    ${back && html`<button class="icon-btn" data-act="${back}" aria-label="Voltar">${icon('back')}</button>`}
    <h2 id="sheet-title">${title}</h2>
    <button class="icon-btn" data-act="closeSheet" aria-label="Fechar">${icon('close')}</button>
  </header><div class="sheet-body">${body}</div>`;
  if (!d.open) d.showModal();
  d.dispatchEvent(new Event('sheet'));
  d.querySelector('.sheet-body').scrollTop = scroll;
  d.querySelector('[autofocus]')?.focus();
}
export const closeSheet = () => dlg().open && dlg().close();

let toastTimer;
let toastUndo;
export function toast(msg, undo) {
  const t = document.getElementById('toast');
  toastUndo = undo;
  t.innerHTML = html`<span>${msg}</span>${undo && html`<button data-act="undo">Desfazer</button>`}`;
  // popover: fica acima do <dialog> aberto
  if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); }
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 6000 : 3500);
}
export function hideToast() {
  const t = document.getElementById('toast');
  t.classList.remove('on');
  if (t.hidePopover && t.matches(':popover-open')) t.hidePopover();
}
export async function runUndo() { const fn = toastUndo; toastUndo = null; hideToast(); await fn?.(); }

export function formError(form, msg) {
  const el = form.querySelector('.error');
  el.textContent = msg;
  el.scrollIntoView({ block: 'nearest' });
}

export const field = (label, name, value = '', { type = 'text', mode, suffix, hint, required, auto, list } = {}) => html`
  <label class="field"><span>${label}${suffix && html` <small>(${suffix})</small>`}</span>
  <input name="${name}" type="${type}" value="${value ?? ''}" autocomplete="off"
    ${mode && html`inputmode="${mode}"`} ${required && html`required`} ${auto && html`autofocus`} ${list && html`list="${list}"`}>
  ${hint && html`<small class="muted">${hint}</small>`}</label>`;

export const select = (label, name, options, value) => html`
  <label class="field"><span>${label}</span><select name="${name}">
  ${options.map(([v, l]) => html`<option value="${v}" ${v === value && html`selected`}>${l}</option>`)}</select></label>`;

/** Arrastar para a esquerda apaga. Cada item também abre um painel com botão Excluir (teclado e leitor de tela). */
export function enableSwipe(root, onDelete) {
  let el = null; let x0 = 0; let dx = 0; let moved = false;
  root.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.swipe > .row');
    if (!row || (e.pointerType === 'mouse' && e.button)) return;
    el = row; x0 = e.clientX; dx = 0; moved = false;
  });
  root.addEventListener('pointermove', (e) => {
    if (!el) return;
    dx = Math.min(0, e.clientX - x0);
    if (dx < -8 && !moved) { moved = true; el.setPointerCapture(e.pointerId); el.classList.add('dragging'); }
    if (moved) el.style.transform = `translateX(${dx}px)`;
  });
  const end = (cancelled) => {
    if (!el) return;
    const row = el; el = null;
    row.classList.remove('dragging');
    if (!cancelled && moved && dx < -100) { row.style.transform = 'translateX(-100%)'; onDelete(row.dataset); } else row.style.transform = '';
  };
  root.addEventListener('pointerup', () => end(false));
  root.addEventListener('pointercancel', () => end(true));
  root.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
}
