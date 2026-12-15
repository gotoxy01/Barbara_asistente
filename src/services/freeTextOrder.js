import { buttonMenu } from '../menus.js';
import { getDeliveryCost, lookupShopping } from './catalogService.js';
import { needsFreeText, parseUtterance } from './utterance.js';

function localTotals(items) {
  const lines = (items || []).map((item) => ({
    label: `${item.cantidad} x ${item.nombre}`,
    usd: Number(item.precio || 0) * Number(item.cantidad || 0),
  }));
  return { lines, totalUsd: lines.reduce((sum, line) => sum + line.usd, 0) };
}

function money(usd) {
  return `$ ${Number(usd || 0).toFixed(2)}`;
}

function cloneOrder(order) {
  return { ...(order || {}), items: (order?.items || []).map((item) => ({ ...item })) };
}

function addItem(order, product, qty) {
  const next = cloneOrder(order);
  const existing = next.items.find((item) => item.sku === product.sku || item.nombre === product.nombre);
  if (existing) existing.cantidad = Number(existing.cantidad) + qty;
  else {
    next.items.push({
      sku: product.sku,
      nombre: product.nombre,
      presentacion: product.presentacion,
      precio: Number(product.precio),
      cantidad: qty,
    });
  }
  return next;
}

function fold(text) {
  return String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function findItem(order, name) {
  const needle = fold(name).split(/[^a-z0-9]+/).find((word) => word.length >= 3) || '';
  const stem = needle.endsWith('s') ? needle.slice(0, -1) : needle;
  if (!stem) return null;
  return (order.items || []).find((item) => fold(item.nombre).includes(stem));
}

function lineList(order, rate, totalsOf = localTotals) {
  const totals = totalsOf.length >= 2 ? totalsOf(order.items, rate) : totalsOf(order.items);
  const shown = [...(totals.lines || []), ...(totals.fees || [])];
  const lines = shown.map((line) => `• ${line.label}: ${money(line.usd)}`);
  const sum = shown.reduce((total, line) => total + Number(line.usd || 0), 0);
  return { totals, text: `${lines.join('\n')}\nTotal: ${money(sum)}` };
}

function nounsOf(name) {
  const stop = new Set(['kilo', 'kilos', 'kg', 'gramo', 'gramos', 'unidad', 'unidades']);
  return String(name || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !stop.has(word));
}

function matchesNoun(product, name) {
  const nouns = nounsOf(name);
  if (!nouns.length) return true;
  const blob = fold(product.nombre);
  return nouns.every((noun) => blob.includes(noun));
}

/**
 * Aplica un pedido dicho en texto. El catálogo y el total salen del código.
 * @returns {{ order, reply, ambiguous: boolean, toolCalls: object[] }}
 */
export function applyUtterance(text, products, order = { items: [] }, rate = 0, totalsOf = localTotals) {
  const parsed = parseUtterance(text);
  let next = cloneOrder(order);
  const notes = [];
  const calls = [];
  const added = [];
  let menu = null;
  if (parsed.action === 'remove') {
    for (const clause of parsed.clauses) {
      const item = findItem(next, clause.name);
      if (!item) notes.push(`No tengo ${clause.name} en el pedido.`);
      else {
        next.items = next.items.filter((entry) => entry !== item);
        notes.push(`Quité ${item.nombre}.`);
        calls.push({ name: 'quitar_producto', args: { producto: clause.name }, result: { ok: true, nombre: item.nombre } });
      }
    }
  } else if (parsed.action === 'set') {
    for (const clause of parsed.clauses) {
      const item = findItem(next, clause.name);
      if (!item) notes.push(`No tengo ${clause.name} para cambiar la cantidad.`);
      else {
        item.cantidad = clause.qty;
        notes.push(`Listo, ${item.nombre} queda en ${clause.qty}.`);
        calls.push({ name: 'agregar_producto', args: { producto: item.nombre, cantidad: clause.qty }, result: { ok: true, reemplazo: true, precio: item.precio } });
      }
    }
  } else {
    let asked = false;
    for (const clause of parsed.clauses) {
      const [found] = lookupShopping(clause.name, products);
      const pool = found?.matches || [];
      const strict = pool.filter((product) => matchesNoun(product, clause.name));
      const chosen = strict.length ? strict : [];
      if (chosen.length === 1) {
        next = addItem(next, chosen[0], clause.qty);
        const usd = Number(chosen[0].precio) * clause.qty;
        added.push(`${clause.qty} ${chosen[0].nombre} (${money(usd)})`);
        calls.push({
          name: 'agregar_producto',
          args: { producto: chosen[0].nombre, cantidad: clause.qty },
          result: { ok: true, precio: chosen[0].precio, nombre: chosen[0].nombre },
        });
      } else if (chosen.length > 1) {
        if (!asked) {
          asked = true;
          const options = chosen.slice(0, 3);
          const question = `¿Cuál ${clause.name} prefiere?`;
          notes.push(question);
          menu = buttonMenu(question, options.map((product) => ({
            id: `menu:pick:${product.sku}:${clause.qty}`,
            title: product.nombre,
          })));
          calls.push({
            name: 'search_catalog',
            args: { consulta: clause.name },
            result: { ok: true, productos: options.map((product) => product.nombre), precios: options.map((product) => product.precio) },
          });
        }
      } else {
        const close = pool.slice(0, 3).map((product) => product.nombre);
        notes.push(close.length
          ? `No tengo «${clause.name}». Lo más parecido: ${close.join(', ')}.`
          : `No tengo «${clause.name}» en el catálogo.`);
        calls.push({ name: 'search_catalog', args: { consulta: clause.name }, result: { ok: false, productos: close } });
      }
    }
    if (asked) {
      const head = added.length ? `Anoté ${added.join(', ')}. ` : '';
      const reply = `${head}${notes.filter((note) => note.startsWith('¿Cuál'))[0] || ''}`.trim();
      if (menu) menu = { ...menu, body: reply };
      return { order: next, reply, ambiguous: true, menu, toolCalls: calls };
    }
  }
  const summary = next.items.length ? `\n\n${lineList(next, rate, totalsOf).text}` : '';
  const more = parsed.action === 'add' && added.length ? '\n\n¿Algo más?' : '';
  return { order: next, reply: `${notes.join('\n')}${summary}${more}`.trim(), ambiguous: false, menu, toolCalls: calls };
}

export function confirmationReply(order, rate = 0, totalsOf = localTotals) {
  if (!order?.items?.length) return 'Todavía no hay productos en el pedido.';
  return `${lineList(order, rate, totalsOf).text}\n\n¿Confirma el pedido para armar la boleta?`;
}

export function isOrderConfirmation(text) {
  return /^(s[ií]|confirmo|confirme|dale|est[aá] bien)$/i.test(String(text || '').trim());
}

export function isReadyToConfirm(text) {
  return /^(es todo|ya es todo|nada m[aá]s|eso es todo)$/i.test(String(text || '').trim());
}

export function isUsualOrderRequest(text) {
  return /lo de siempre|lo mismo|lo de la vez pasada|rep[ií]te(me)? el pedido/i.test(fold(text));
}

/** Oferta al saludar, si ya hubo un pedido entregado o pagado. */
export function usualOrderOffer(order, profile = null) {
  if (!order?.items?.length) return '';
  const items = order.items.slice(0, 4).map((item) => `${item.cantidad} ${item.nombre}`).join(', ');
  const address = profile?.addresses?.[0]?.text || order.address || '';
  const where = address ? ` La dirección que tengo es ${address}; confírmela si la uso.` : '';
  const pay = profile?.payment_method || ((order.payment_reference || order.payment_note) ? 'Pago móvil' : '');
  const payLine = pay ? ` El pago que usó fue ${pay}; confírmelo si quiere el mismo.` : '';
  return `¿Le preparo lo mismo de la vez pasada? ${items}.${where}${payLine}`;
}

/** Copia el último pedido y deja dirección y pago para confirmar, sin cobrar delivery a escondidas. */
export function repeatUsualOrder(last, profile = null) {
  const items = (last?.items || []).filter((item) => item?.nombre).map((item) => ({ ...item }));
  const address = profile?.addresses?.[0]?.text || last?.address || '';
  const pickup = (profile?.fulfillment || last?.fulfillment) === 'pickup';
  const delivery = !pickup && Boolean(address);
  const order = {
    items,
    address: address || null,
    fulfillment: pickup ? 'pickup' : (address ? 'delivery' : null),
  };
  const totalsOf = (list) => {
    const base = localTotals(list);
    if (delivery) base.fees = [{ label: '🚚 Delivery', usd: getDeliveryCost() }];
    return base;
  };
  const pay = profile?.payment_method || ((last?.payment_reference || last?.payment_note) ? 'Pago móvil' : '');
  const where = address
    ? `La dirección que tengo es ${address}. ¿La uso?`
    : '¿Me dice la dirección con el número de casa, o prefiere retiro en tienda?';
  const payLine = pay ? ` El pago de la vez pasada fue ${pay}. ¿Lo uso otra vez?` : '';
  const summary = items.length ? lineList(order, 0, totalsOf).text : 'No tengo productos de ese pedido.';
  return { order, paymentMethod: pay, reply: `Le dejo lo de siempre:\n\n${summary}\n\n${where}${payLine}` };
}

export { needsFreeText };
