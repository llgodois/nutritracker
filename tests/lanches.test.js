import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { portion, searchTaco } from '../js/calc.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
const all = [...read('lanches'), ...read('taco'), ...read('pof')];
const names = (q) => searchTaco(all, q).map((f) => f.name);

test('lanches: acha do jeito que se escreve', () => {
  for (const q of ['hambúrguer artesanal', 'hamburguer', 'hamburger', 'burger artesanal', 'hambúrguer caseiro']) assert.match(names(q)[0], /^Hambúrguer (artesanal|smash)/, q);
  for (const q of ['macdonalds', 'mcdonalds', "mcdonald's", 'mac donalds', 'mequi', 'big mac', 'bigmac']) assert.equal(names(q)[0], 'Big Mac', q);
  assert.ok(searchTaco(all, 'mc donalds').every((f) => f.brand === "McDonald's"));
  assert.equal(names('x-tudo')[0], 'X-tudo'); assert.equal(names('xsalada')[0], 'X-salada'); assert.equal(names('whopper')[0], 'Whopper');
  assert.equal(names('hot dog')[0], 'Cachorro-quente'); assert.ok(names('burger king').includes('Whopper'));
});
test('lanches: calorias coerentes e valores por unidade', () => {
  for (const f of read('lanches')) assert.ok(Math.abs(4 * f.carbs + 9 * f.fat + 4 * f.protein - f.calories) <= Math.max(15, f.calories * 0.12), f.name);
  const mac = all.find((f) => f.name === 'Big Mac'); assert.equal(portion(mac, mac.measures[0][1]).calories, 524);
  const made = all.find((f) => f.name === 'Hambúrguer artesanal'); const one = portion(made, made.measures[0][1]).calories; assert.ok(one > 600 && one < 800);
});
