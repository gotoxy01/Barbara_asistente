import './setup.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getProducts } from '../src/services/catalogService.js';
import { applyUtterance, confirmationReply } from '../src/services/freeTextOrder.js';
import { parseUtterance } from '../src/services/utterance.js';
import { answerFromSheet } from '../src/services/storeSheet.js';
import { HANDOFF_REPLY, handoffReason } from '../src/services/handoff.js';
import { groundedReply, ungroundedPrices } from '../src/services/guardrails.js';
import { MEDIA_FALLBACK, mediaToCustomerText } from '../src/services/mediaService.js';
import { computeTotals } from '../src/services/orderService.js';

const products = getProducts().filter((product) => product.categoria !== 'politica');

describe('pedido en texto libre', () => {
  it('entiende varias cantidades, el habla venezolana y un cambio', () => {
    const parsed = parseUtterance('dame 2 harinas pan, un kilo de queso duro y un cartón de huevos');
    assert.equal(parsed.action, 'add');
    assert.equal(parsed.clauses.length, 3);
    assert.equal(parsed.clauses[0].qty, 2);
    assert.match(parsed.clauses[0].name, /harina/i);
    assert.equal(parsed.clauses[1].qty, 1);
    assert.equal(parsed.clauses[1].unit, 'kg');
    assert.equal(parseUtterance('un cuartico de queso').clauses[0].qty, 0.25);
    assert.equal(parseUtterance('medio cartón de huevos').clauses[0].qty, 15);
    assert.equal(parseUtterance('una docena de huevos').clauses[0].qty, 12);
    assert.equal(parseUtterance('quita los huevos').action, 'remove');
    assert.equal(parseUtterance('mejor 3 harinas').action, 'set');
    assert.equal(parseUtterance('mejor 3 harinas').clauses[0].qty, 3);
  });

  it('anota lo que el catálogo reconoce y el total sale del código', () => {
    const applied = applyUtterance('dame 2 aceite y un arroz', products, { items: [] }, 40, (items, rate) => computeTotals(items, { rate }));
    assert.ok(applied.order.items.length >= 1);
    assert.match(applied.reply, /¿Algo más\?|¿Cuál/);
    assert.match(applied.reply, /Total:/);
    const totals = computeTotals(applied.order.items, { rate: 40 });
    assert.match(applied.reply, new RegExp(totals.totalUsd.toFixed(2)));
    const edited = applyUtterance('quita el arroz', products, applied.order, 40);
    assert.equal(edited.order.items.some((item) => /arroz/i.test(item.nombre)), false);
  });

  it('antes de la boleta muestra el pedido y pide confirmación', () => {
    const order = { items: [{ nombre: 'Arroz', cantidad: 1, precio: 1.9, presentacion: '1 kg' }] };
    const text = confirmationReply(order, 40, (items, rate) => computeTotals(items, { rate }));
    assert.match(text, /Arroz/);
    assert.match(text, /¿Confirma el pedido para armar la boleta\?/);
    assert.equal(text.includes('TOTAL A PAGAR'), false);
  });
});

describe('ficha, pase a persona y precios', () => {
  it('responde el horario de la ficha y pasa lo que no está', () => {
    const sheet = { hours: 'de 8 a 6', gives_credit: false, payment_methods: 'Pago móvil', address: '', pickup: '', returns_policy: '', delivery_zones: [], faq: [] };
    assert.match(answerFromSheet('¿a qué hora abren?', sheet).answer, /8 a 6/);
    assert.equal(answerFromSheet('¿dónde están?', sheet).handoff, true);
    assert.equal(handoffReason('quiero hablar con una persona'), 'pidió una persona');
    assert.equal(HANDOFF_REPLY, 'Déjeme consultarlo con un compañero, ya le escribe 🙏');
  });

  it('no deja pasar un precio que no vino de una herramienta', () => {
    const calls = [{ name: 'agregar_producto', result: { ok: true, precio: 1.8 } }];
    assert.deepEqual(ungroundedPrices('Quedó en $ 1.80', calls), []);
    assert.equal(ungroundedPrices('Son $ 9.99', calls).length, 1);
    assert.match(groundedReply('Son $ 9.99', calls), /sistema/);
  });

  it('si la foto o la nota no se leen, pide que lo escriba', async () => {
    const failed = await mediaToCustomerText({ mimeType: 'image/jpeg', data: 'abc', read: async () => { throw new Error('falla'); } });
    assert.equal(failed.ok, false);
    assert.equal(failed.text, MEDIA_FALLBACK);
    const big = await mediaToCustomerText({ mimeType: 'audio/ogg', data: 'x'.repeat(4_000_001), read: async () => 'hola' });
    assert.equal(big.text, MEDIA_FALLBACK);
  });
});
