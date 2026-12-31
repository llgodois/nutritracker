import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchTaco } from '../js/calc.js';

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
