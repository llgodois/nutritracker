import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRecipes } from '../js/calc.js';

test('receitas coladas: nome, porções e gramas em várias formas', () => {
  const [a, b] = parseRecipes('Marmita de frango (9 porções):\n- 80g de arroz\n• feijão, 52,5 g\n\nPão caseiro rende 12 fatias\n500 gramas de farinha de trigo\n30 ml óleo');
  assert.deepEqual(a, { name: 'Marmita de frango', portions: 9, items: [{ query: 'arroz', grams: 80 }, { query: 'feijão', grams: 52.5 }] });
  assert.deepEqual(b, { name: 'Pão caseiro', portions: 12, items: [{ query: 'farinha de trigo', grams: 500 }, { query: 'óleo', grams: 30 }] });
});
test('receitas coladas: texto sem gramas não cria nada e ingrediente solto ganha nome', () => {
  assert.deepEqual(parseRecipes('oi\ntudo bem'), []); assert.equal(parseRecipes('80 g arroz')[0].name, 'Receita');
  assert.equal(parseRecipes('X\n10 g Milho, amido, cru')[0].items[0].query, 'Milho, amido, cru');
  assert.equal(parseRecipes('X\n100 g grão-de-bico')[0].items[0].query, 'grão-de-bico');
});
