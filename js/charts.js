import { parseDay } from './calc.js';
import { n0, n1 } from './ui.js';

const live = new Set();
export const destroyCharts = () => { live.forEach((c) => c.destroy()); live.clear(); };
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const short = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const long = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });

function options(unit, tooltipTitle) {
  Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
  Chart.defaults.font.size = 12;
  const axis = { ticks: { color: css('--text-2'), maxRotation: 0 }, border: { display: false } };
  return {
    responsive: true, maintainAspectRatio: false,
    animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 300 },
    interaction: { mode: 'nearest', axis: 'x', intersect: false },
    scales: {
      x: { ...axis, grid: { display: false } },
      y: { ...axis, grid: { color: css('--line') }, ticks: { ...axis.ticks, maxTicksLimit: 5, callback: (v) => n1(v) } },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        displayColors: false, backgroundColor: css('--tooltip'), titleColor: css('--text'), bodyColor: css('--text'),
        padding: 10, cornerRadius: 8,
        callbacks: { title: tooltipTitle, label: (i) => `${n1(i.parsed.y)}${unit}` },
      },
    },
  };
}

/** Linha com eixo de tempo proporcional: um mês sem registro aparece como um mês. */
export function lineChart(canvas, points, unit, raw) {
  const o = options(` ${unit}`, (i) => long.format(i[0].parsed.x));
  const xs = points.map((p) => parseDay(p.date).getTime());
  const day = 864e5;
  const span = Math.max(1, (xs.at(-1) - xs[0]) / day);
  o.scales.x = {
    ...o.scales.x, type: 'linear', min: xs[0] - (xs.length === 1 ? day : 0), max: xs.at(-1) + (xs.length === 1 ? day : 0),
    ticks: { ...o.scales.x.ticks, maxTicksLimit: 5, stepSize: Math.ceil(span / 4) * day, callback: (v) => short.format(v) },
  };
  if (raw) { o.interaction.mode = 'index'; o.plugins.tooltip.callbacks.label = (i) => `${i.dataset.label}: ${n1(i.parsed.y)} ${unit}`; }
  o.scales.y.grace = '15%';
  o.layout = { padding: { right: 8 } };
  live.add(new Chart(canvas, {
    type: 'line',
    data: { datasets: [...(raw ? [{
      label: 'Pesagem', data: raw.map((p) => ({ x: parseDay(p.date).getTime(), y: p.value })), showLine: false, clip: 10,
      backgroundColor: css('--text-2'), borderColor: css('--text-2'), pointRadius: raw.length > 60 ? 1.5 : 3, pointHoverRadius: 5,
    }] : []), {
      label: 'Tendência', order: -1,
      data: points.map((p, i) => ({ x: xs[i], y: p.value })), borderColor: css('--chart'), backgroundColor: css('--chart'),
      clip: 10, borderWidth: 2, cubicInterpolationMode: 'monotone', pointRadius: raw && points.length > 1 || points.length > 60 ? 0 : 4, pointHoverRadius: 6,
      pointBorderColor: css('--card'), pointBorderWidth: 2,
    }] },
    options: o,
  }));
}

export function weekBars(canvas, weeks, unit) {
  const o = options(unit, (i) => `Semana de ${long.format(parseDay(weeks[i[0].dataIndex].week))}`);
  o.scales.y.beginAtZero = true;
  o.scales.y.ticks.precision = 0;
  o.scales.y.ticks.callback = (v) => n0(v);
  live.add(new Chart(canvas, {
    type: 'bar',
    data: {
      labels: weeks.map((w) => short.format(parseDay(w.week))),
      datasets: [{ data: weeks.map((w) => w.value), backgroundColor: css('--chart'), borderRadius: 4, maxBarThickness: 24 }],
    },
    options: o,
  }));
}
