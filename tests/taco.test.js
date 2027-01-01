import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchTaco, searchSimilar } from '../js/calc.js';

const taco = JSON.parse(readFileSync(new URL('../data/taco.json', import.meta.url)));
const first = (q) => searchTaco(taco, q)[0]?.name;

test('acha comida de marmita do jeito que se fala', () => {
  assert.equal(first('arroz branco'), 'Arroz, tipo 1, cozido');
  assert.equal(first('feijão carioca'), 'Feijão, carioca, cozido');
  assert.equal(first('peito de frango grelhado'), 'Frango, peito, sem pele, grelhado');
  assert.equal(first('carne moída'), 'Carne, bovina, acém, moído, cozido');
  assert.match(first('batata doce'), /^Batata, doce, cozida/);
  assert.match(first('ovos cozidos'), /^Ovo, .*cozid/);
  assert.match(first('macaxeira'), /^Mandioca/);
});
test('cru aparece quando pedido', () => assert.equal(first('arroz branco cru'), 'Arroz, tipo 1, cru'));
test('sem resultado para termo inexistente', () => assert.deepEqual(searchTaco(taco, 'xyzw'), []));
const pof = JSON.parse(readFileSync(new URL('../data/pof.json', import.meta.url)));
test('IBGE completa o que falta na TACO', () => {
  const all = [...taco, ...pof]; const top = (q) => searchTaco(all, q)[0]?.name;
  assert.equal(top('batata palha'), 'Batata palha');
  assert.equal(top('arroz branco'), 'Arroz, tipo 1, cozido');
  assert.equal(top('peito de frango grelhado'), 'Frango, peito, sem pele, grelhado');
  assert.doesNotMatch(top('leite integral'), /pó/);
  assert.equal(top('strogonoff'), 'Strogonoff');
  assert.deepEqual(searchTaco(all, 'pão caseiro'), []);
  assert.ok(searchSimilar(all, 'pão caseiro').every((f) => /pão/i.test(f.name)));
  assert.deepEqual(searchSimilar(all, 'xyzw qwert'), []);
  assert.equal(new Set(all.map((f) => f.key)).size, all.length);
});
test('preposições não atrapalham e a palavra exata vem antes', () => {
  const all = [...taco, ...pof]; const top = (q) => searchTaco(all, q)[0]?.name;
  assert.equal(top('café em pó'), 'Café, pó, torrado');
  assert.equal(top('café coado'), 'Café, infusão 10%');
  assert.equal(top('café sem açúcar'), 'Café, infusão 10%');
  assert.ok(searchTaco(all, 'café solúvel').some((f) => f.name === 'Nescafé'));
  assert.match(top('sal'), /^Sal,/); assert.match(top('maçã'), /^Maçã/); assert.match(top('chocolate em pó'), /^Chocolate em pó/);
});
