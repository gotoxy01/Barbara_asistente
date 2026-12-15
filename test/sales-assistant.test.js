import './setup.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getProducts } from '../src/services/catalogService.js';
import { applyUtterance, confirmationReply, repeatUsualOrder, usualOrderOffer } from '../src/services/freeTextOrder.js';
import { needsFreeText, parseUtterance } from '../src/services/utterance.js';
import { answerFromSheet } from '../src/services/storeSheet.js';
import { HANDOFF_REPLY, handoffReason } from '../src/services/handoff.js';
import { groundedReply, ungroundedPrices } from '../src/services/guardrails.js';
import { MEDIA_FALLBACK, VOICE_PREFIX, mediaToCustomerText } from '../src/services/mediaService.js';
import { renderBoleta } from '../src/services/orderService.js';

const products = getProducts().filter((product) => product.categoria !== 'politica');

function assertBalances(text) {
  const marker = text.match(/TOTAL A PAGAR|Total:/i);
  assert.ok(marker, text);
  const head = text.slice(0, marker.index);
  const tail = text.slice(marker.index);
  const lineUsd = [...head.matchAll(/\$\s*(\d+(?:\.\d+)?)/g)].map((match) => Number(match[1]));
  const totalMatch = tail.match(/\$\s*(\d+(?:\.\d+)?)/);
  assert.ok(lineUsd.length >= 1, text);
  assert.ok(totalMatch, text);
  const sum = Math.round(lineUsd.reduce((total, usd) => total + usd, 0) * 100) / 100;
  assert.equal(Math.round(Number(totalMatch[1]) * 100) / 100, sum);
}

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

  it('anota aceite y arroz, y el total es la suma de las líneas', () => {
    assert.equal(needsFreeText('un arroz'), true);
    const applied = applyUtterance('dame 2 aceite y un arroz', products, { items: [] });
    assert.equal(applied.order.items.some((item) => /aceite/i.test(item.nombre)), true);
    assert.equal(applied.order.items.some((item) => /arroz/i.test(item.nombre)), true);
    assert.equal(/pasta/i.test(applied.reply), false);
    assert.equal(/delivery/i.test(applied.reply), false);
    assertBalances(applied.reply);
    const edited = applyUtterance('quita el arroz', products, applied.order);
    assert.equal(edited.order.items.some((item) => /arroz/i.test(item.nombre)), false);
    assertBalances(edited.reply);
  });

  it('un arroz no ofrece pasta, y si hay varios pregunta solo por arroz', () => {
    const one = applyUtterance('un arroz', products, { items: [] });
    assert.equal(one.ambiguous, false);
    assert.equal(one.order.items.length, 1);
    assert.match(one.order.items[0].nombre, /arroz/i);
    assert.equal(/pasta/i.test(one.reply), false);
    assertBalances(one.reply);

    const rice = products.find((product) => /arroz/i.test(product.nombre));
    const extra = { ...rice, sku: 'arroz-extra', nombre: 'Arroz Integral Premium' };
    const asked = applyUtterance('dame 2 aceite y un arroz', [...products, extra], { items: [] });
    assert.equal(asked.ambiguous, true);
    assert.match(asked.reply, /Anoté 2 .+ \(\$ 8\.80\)\. ¿Cuál arroz prefiere\?/);
    assert.equal(asked.reply.includes('Total:'), false);
    assert.equal(/pasta/i.test(asked.reply), false);
    assert.equal(asked.menu.kind, 'buttons');
    assert.ok(asked.menu.options.length >= 2);
    assert.ok(asked.menu.options.every((option) => /arroz/i.test(option.title)));
    assert.ok(asked.menu.options.every((option) => option.id.startsWith('menu:pick:')));
  });

  it('cambia la cantidad y, si hay delivery, lo lista en su propia línea', () => {
    const cart = { items: [{ sku: 'h', nombre: 'Harina de Maíz Blanca P.A.N.', precio: 1.8, cantidad: 1, presentacion: '1 kg' }] };
    const set = applyUtterance('mejor 3 harinas', products, cart);
    assert.equal(set.order.items[0].cantidad, 3);
    assertBalances(set.reply);
    const gone = applyUtterance('quita la harina', products, set.order);
    assert.equal(gone.order.items.length, 0);

    const withFee = applyUtterance('dame 2 aceite', products, { items: [] }, 0, (items) => ({
      lines: items.map((item) => ({ label: `${item.cantidad} x ${item.nombre}`, usd: item.precio * item.cantidad })),
      fees: [{ label: '🚚 Delivery', usd: 1.5 }],
    }));
    assert.match(withFee.reply, /Delivery/);
    assert.match(withFee.reply, /\$ 1\.50/);
    assertBalances(withFee.reply);
  });

  it('antes de la boleta el total cuadra con las líneas, también en la boleta', () => {
    const order = { items: [{ nombre: 'Arroz Blanco Mary Tipo I', cantidad: 1, precio: 1.9, presentacion: '1 kg' }] };
    const text = confirmationReply(order);
    assert.match(text, /Arroz/);
    assert.match(text, /¿Confirma el pedido para armar la boleta\?/);
    assert.equal(text.includes('TOTAL A PAGAR'), false);
    assert.equal(/delivery/i.test(text), false);
    assertBalances(text);
    const boleta = renderBoleta([{ nombre: 'Aceite Vegetal El Rey', cantidad: 2, precio: 4.4, presentacion: '1 L' }], { rate: 40 });
    assert.match(boleta, /Delivery/);
    assertBalances(boleta);
  });

  it('ofrece lo de siempre con la dirección y el pago guardados', () => {
    const last = {
      items: [{ cantidad: 2, nombre: 'Aceite Vegetal El Rey', precio: 4.4, presentacion: '1 L' }],
      address: 'Calle Lecumberry, casa 12',
      fulfillment: 'delivery',
      payment_reference: '8891',
      lifecycle: 'entregado',
    };
    const offer = usualOrderOffer(last, { payment_method: 'Pago móvil', addresses: [{ text: 'Calle Lecumberry, casa 12' }] });
    assert.match(offer, /lo mismo de la vez pasada/);
    assert.match(offer, /2 Aceite Vegetal El Rey/);
    assert.match(offer, /Calle Lecumberry, casa 12/);
    assert.match(offer, /Pago móvil/);
    const repeated = repeatUsualOrder(last, { payment_method: 'Pago móvil', addresses: [{ text: 'Calle Lecumberry, casa 12' }], fulfillment: 'delivery' });
    assert.equal(repeated.order.items[0].cantidad, 2);
    assert.equal(repeated.order.address, 'Calle Lecumberry, casa 12');
    assert.match(repeated.reply, /Delivery/);
    assert.match(repeated.reply, /¿La uso\?/);
    assert.match(repeated.reply, /Pago móvil/);
    assertBalances(repeated.reply);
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

  it('una nota o una foto leída se convierte en el texto del pedido', async () => {
    const voice = await mediaToCustomerText({ mimeType: 'audio/ogg', data: 'abc', read: async () => 'dame 2 aceite y un arroz' });
    assert.equal(voice.ok, true);
    assert.match(voice.text, new RegExp(`^${VOICE_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.match(voice.text, /dame 2 aceite y un arroz/);
    const photo = await mediaToCustomerText({ mimeType: 'image/jpeg', data: 'abc', read: async () => '2 aceite y un arroz' });
    assert.equal(photo.ok, true);
    assert.match(photo.text, /\[Lista en foto\] 2 aceite y un arroz/);
  });
});
