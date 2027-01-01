import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLabel, toLines } from '../js/label.js';

const pick = ({ calories, carbs, fat, protein, base, ok }) => [calories, carbs, fat, protein, base, ok];

test('rótulo atual, com colunas de 100 g e porção', () => {
  const r = parseLabel('Porção: 60 g (3 colheres)\n100 g 60 g %VD*\nValor energético (kcal) 26 15 1\nCarboidratos (g) 6,2 3,7 1\nAçúcares totais (g) 3,2 1,9\nProteínas (g) 0 0 0\nGorduras totais (g) 0 0 0\nGorduras saturadas (g) 0 0 0\nFibras (g) 0,6 0,4 2\nSódio (mg) 360 216 11');
  assert.deepEqual(pick(r), [26, 6.2, 0, 0, 100, true]); assert.equal(r.sodium, 360); assert.equal(r.fiber, 0.6);
});
test('rótulo antigo, só por porção', () => {
  const r = parseLabel('Porção de 60g (3 colheres de sopa)\nValor Energético 24 kcal=101 kJ 1%\nCarboidratos 5,9g 2%\nProteínas 1,1g 1%\nGorduras Totais 0g 0%\nGorduras Saturadas 0g 0%\nFibra alimentar 1,3g 5%\nSódio 227 mg 10%');
  assert.deepEqual(pick(r), [24, 5.9, 0, 1.1, 60, true]);
});
test('rótulo em texto corrido', () => {
  const r = parseLabel('Porção: 75g\nPor 100 g (75 g, %VD): Valor energético 189 kcal (142 kcal, 7%) • Carboidratos 3,6 g (2,7 g, 1%), dos quais: Açúcares totais 2,2 g • Proteínas 23 g (17 g, 34%) • Gorduras totais 9,2 g (6,9 g, 11%), das quais: Gorduras saturadas 2,4 g');
  assert.deepEqual(pick(r), [189, 3.6, 9.2, 23, 100, true]);
});
test('título de 100 ml ilegível: as colunas mostram a base certa', () => {
  const r = parseLabel('Porção: 200 ml (1 copo)\n1OO rnl2OO rnl %VD\nValor energético (kcal) 58 116 6\nCarboidratos (g) 4,6 9,2 3\nProteínas (g) 3,1 6,2 12\nGorduras totais (g) 3 6 9');
  assert.deepEqual(pick(r), [58, 4.6, 3, 3.1, 100, true]);
});
test('letras trocadas e vírgula perdida', () => {
  const r = parseLabel('Porção: 15 g\n100 g 15 g\nValor enerético (kca) 182 27\nCartboidratos (g) 43 0,6\nPoteinas (g) 2,9 0,4\nGeor stts t(g) 17 2,5\nGorduras saturadas (g) 11 1,6');
  assert.deepEqual(pick(r), [182, 4.3, 17, 2.9, 100, true]);
});
test('número errado não passa como certo', () => {
  assert.equal(parseLabel('100 g\nValor energético (kcal) 304\nCarboidratos (g) 6,7\nProteínas (g) 0,6\nGorduras totais (g) 3').ok, false);
  const nothing = parseLabel('foto sem tabela'); assert.equal(nothing.found, 0); assert.equal(nothing.ok, false);
});
test('junta trechos de uma foto inclinada na linha certa', () => {
  const box = (x, y, w, text) => [[[x, y], [x + w, y + w * 0.1], [x + w, y + w * 0.1 + 20], [x, y + 20]], text];
  assert.equal(toLines([box(300, 30, 20, '58'), box(0, 0, 200, 'Energia'), box(0, 40, 200, 'Proteinas'), box(300, 70, 20, '3')]), 'Energia  58\nProteinas  3');
});
