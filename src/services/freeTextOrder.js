import { lookupShopping } from './catalogService.js';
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

function findItem(order, name) {
  const needle = String(name || '').toLowerCase();
  return (order.items || []).find((item) => String(item.nombre || '').toLowerCase().includes(needle.split(' ')[0]));
}

function lineList(order, rate, totalsOf = localTotals) {
  const totals = totalsOf.length >= 2 ? totalsOf(order.items, rate) : totalsOf(order.items);
  const lines = (totals.lines || []).map((line) => `• ${line.label}: ${money(line.usd)}`);
  return { totals, text: `${lines.join('\n')}\nTotal: ${money(totals.totalUsd)}` };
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
      const matches = found?.matches || [];
      if (matches.length === 1) {
        next = addItem(next, matches[0], clause.qty);
        notes.push(`${clause.qty}${clause.unit === 'kg' ? ' kg' : ' x'} ${matches[0].nombre}`);
        calls.push({
          name: 'agregar_producto',
          args: { producto: matches[0].nombre, cantidad: clause.qty },
          result: { ok: true, precio: matches[0].precio, nombre: matches[0].nombre },
        });
      } else if (matches.length > 1) {
        asked = true;
        const options = matches.slice(0, 3).map((product) => product.nombre);
        notes.push(`¿Cuál ${clause.name}? ${options.join(', ')}.`);
        calls.push({ name: 'search_catalog', args: { consulta: clause.name }, result: { ok: true, productos: options, precios: matches.slice(0, 3).map((product) => product.precio) } });
      } else {
        notes.push(`No tengo «${clause.name}» así en el catálogo.`);
        calls.push({ name: 'search_catalog', args: { consulta: clause.name }, result: { ok: false, productos: [] } });
      }
    }
    if (!asked && calls.some((call) => call.result?.ok)) notes.push('¿Algo más?');
  }
  const summary = next.items.length ? `\n\n${lineList(next, rate, totalsOf).text}` : '';
  return { order: next, reply: `${notes.join('\n')}${summary}`.trim(), ambiguous: notes.some((note) => note.startsWith('¿Cuál')), toolCalls: calls };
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

export { needsFreeText };
