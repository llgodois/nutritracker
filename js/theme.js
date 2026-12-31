// Roda antes da primeira pintura para o tema claro não piscar escuro.
try {
  const s = JSON.parse(localStorage.getItem('nutritracker:settings'));
  if (s && s.theme === 'light') document.documentElement.dataset.theme = 'light';
} catch { /* mantém o tema escuro */ }
