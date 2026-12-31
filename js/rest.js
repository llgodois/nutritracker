// Cronômetro de descanso. Fica dentro do painel quando ele está aberto (o <dialog> bloqueia toques fora dele).
import { html, icon } from './ui.js';

let end = 0; let total = 0; let tick; let audio; let lock;
const bar = document.createElement('div');
bar.id = 'rest'; bar.hidden = true; bar.setAttribute('role', 'timer');
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function mountRest() {
  const d = document.getElementById('sheet');
  (d.open ? d : document.body).append(bar);
}

async function keepAwake(on) {
  try {
    if (on && !lock && !document.hidden) { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); }
    if (!on) { await lock?.release(); lock = null; }
  } catch { /* sem suporte ou bateria fraca: o cronômetro segue normalmente */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && end) { keepAwake(true); update(); } });

function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audio) return;
  for (const at of [0, 0.25, 0.5]) {
    const o = audio.createOscillator(); const g = audio.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.25, audio.currentTime + at); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + at + 0.18);
    o.connect(g).connect(audio.destination); o.start(audio.currentTime + at); o.stop(audio.currentTime + at + 0.2);
  }
}

function update() {
  const left = Math.ceil((end - Date.now()) / 1000);
  if (left <= 0) {
    if (left > -5) beep(); // se o app ficou em segundo plano, não apita atrasado
    clearInterval(tick); end = 0; keepAwake(false);
    bar.innerHTML = html`<b class="grow" role="status">Descanso terminado</b><button type="button" class="link" data-act="restSkip">Fechar</button>`;
    bar.style.setProperty('--p', '100%');
    tick = setTimeout(stopRest, 6000);
    return;
  }
  bar.querySelector('b').textContent = mmss(left);
  bar.style.setProperty('--p', `${Math.min(100, 100 - (left / total) * 100)}%`);
}

export function startRest(seconds) {
  if (!seconds) return;
  try { audio ??= new (window.AudioContext ?? window.webkitAudioContext)(); audio.resume(); } catch { /* sem som */ }
  clearInterval(tick); clearTimeout(tick);
  total = seconds; end = Date.now() + seconds * 1000;
  bar.hidden = false;
  bar.innerHTML = html`<span class="small">Descanso</span><b class="grow"></b><button type="button" data-act="restAdd" data-s="-15" aria-label="Tirar 15 segundos">−15</button><button type="button" data-act="restAdd" data-s="15" aria-label="Somar 15 segundos">+15</button><button type="button" class="icon-btn" data-act="restSkip" aria-label="Pular descanso">${icon('close')}</button>`;
  mountRest(); update(); keepAwake(true);
  tick = setInterval(update, 250);
}
export function stopRest() { clearInterval(tick); clearTimeout(tick); end = 0; bar.hidden = true; keepAwake(false); }

export const actions = {
  restAdd: (el) => { const s = Number(el.dataset.s); end += s * 1000; total = Math.max(total, Math.ceil((end - Date.now()) / 1000)); update(); },
  restSkip: stopRest,
};
