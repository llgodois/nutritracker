import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { indexProducts, searchProducts } from '../js/calc.js';

const { foods, same } = JSON.parse(readFileSync(new URL('../data/produtos.json', import.meta.url)));
const index = indexProducts(foods.map(([code, name, brand]) => ({ code, name, brand })));

test('produtos: dados plausíveis e códigos únicos', () => {
  assert.ok(foods.length > 20000);
  const codes = new Set(foods.map((f) => f[0])); assert.equal(codes.size, foods.length);
  for (const [dup, code] of Object.entries(same)) { assert.ok(codes.has(code)); assert.ok(!codes.has(dup)); }
  for (const [, name, , kcal, c, g, p] of foods) assert.ok(name && kcal >= 0 && kcal <= 905 && c + g + p <= 102.1, name);
});
test('produtos: acha por nome e marca em qualquer ordem', () => {
  for (const [q, name, brand] of [['batata palha yoki', /batata palha/i, /yoki/i], ['yoki batata palha', /batata palha/i, /yoki/i], ['requeijao vigor', /requeij/i, /vigor/i]]) {
    const [top] = searchProducts(index, q); assert.match(top.name, name); assert.match(top.brand, brand);
  }
  assert.ok(searchProducts(index, 'whey').length === 30); assert.deepEqual(searchProducts(index, 'xyzwq'), []); assert.deepEqual(searchProducts(index, 'de'), []);
});
