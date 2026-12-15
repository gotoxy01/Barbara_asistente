/**
 * Textos de los menús de WhatsApp. Cámbielos aquí; el resto del programa solo usa estos rótulos.
 * Límites de la Cloud API: botón ≤20, fila ≤24, descripción ≤72, 3 botones, 10 filas.
 */

export const LIMITS = {
  buttonTitle: 20,
  listTitle: 24,
  listDescription: 72,
  maxButtons: 3,
  maxRows: 10,
  pageSize: 7,
};

export const LABELS = {
  verProductos: 'Ver productos',
  hacerPedido: 'Hacer pedido',
  miPedido: 'Mi pedido',
  asesor: 'Hablar con un asesor',
  verMas: 'Ver más',
  cantidad1: '1',
  cantidad2: '2',
  otraCantidad: 'Otra cantidad',
  agregarOtro: 'Agregar otro',
  esTodo: 'Ya es todo',
  volver: '⬅️ Volver',
  buscar: '🔎 Buscar',
  buscarOtra: 'Buscar otra cosa',
  seguir: 'Seguir comprando',
  quitar: 'Quitar uno',
  delivery: 'Delivery',
  retiro: 'Retiro en tienda',
  usarDireccion: 'Usar esta dirección',
  otraDireccion: 'Otra dirección',
  yaPague: 'Ya pagué',
  modificar: 'Modificar pedido',
  cancelar: 'Cancelar pedido',
  pagoOk: 'Pago verificado',
  pagoNo: 'Rechazar',
  hay: 'Hay',
  noHay: 'No hay',
};

export function clip(text, max) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trim()}…`;
}

export function slug(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

export function moneyLine(usd, rate) {
  const dollars = `$ ${Number(usd).toFixed(2)}`;
  if (!(rate > 0)) return dollars;
  return `${dollars} · Bs. ${(Number(usd) * rate).toFixed(2)}`;
}

function option(id, title, description = '', titleMax = LIMITS.listTitle) {
  return {
    id: String(id).slice(0, 200),
    title: clip(title, titleMax),
    description: description ? clip(description, LIMITS.listDescription) : '',
  };
}

export function buttonMenu(body, buttons) {
  return {
    kind: 'buttons',
    body: String(body || '').slice(0, 1024),
    options: buttons.slice(0, LIMITS.maxButtons).map((button) => option(button.id, button.title, '', LIMITS.buttonTitle)),
  };
}

export function listMenu(body, rows) {
  return {
    kind: 'list',
    body: String(body || '').slice(0, 1024),
    options: rows.slice(0, LIMITS.maxRows).map((row) => option(row.id, row.title, row.description || '')),
  };
}

export function mainMenu() {
  return listMenu('¿En qué le puedo ayudar?', [
    { id: 'menu:productos', title: LABELS.verProductos },
    { id: 'menu:pedido', title: LABELS.hacerPedido },
    { id: 'menu:mipedido', title: LABELS.miPedido },
    { id: 'menu:asesor', title: LABELS.asesor },
  ]);
}

export function groupName(product) {
  const name = String(product?.nombre || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (name.startsWith('harina')) return 'Harinas';
  return product?.categoria || 'Otros';
}

function controls({ moreId = null, backId = 'menu:back' } = {}) {
  const rows = [];
  if (moreId) rows.push({ id: moreId, title: LABELS.verMas });
  rows.push({ id: 'menu:todo', title: LABELS.esTodo });
  rows.push({ id: backId, title: LABELS.volver });
  return rows;
}

export function categoryMenu(products) {
  const names = [...new Set((products || []).map(groupName))];
  const room = LIMITS.maxRows - 3;
  const rows = names.slice(0, room).map((name) => ({
    id: `menu:cat:${slug(name)}`,
    title: name,
  }));
  rows.push({ id: 'menu:buscar', title: LABELS.buscar });
  rows.push(...controls());
  return listMenu('Estas son las categorías. Elija una:', rows);
}

export function productMenu(products, group, page = 0, rate = 0) {
  const all = (products || []).filter((product) => slug(groupName(product)) === slug(group));
  const more = (all.length - page * LIMITS.pageSize) > LIMITS.pageSize;
  const reserved = more ? 3 : 2;
  const room = LIMITS.maxRows - reserved;
  const start = page * LIMITS.pageSize;
  const slice = all.slice(start, start + room);
  const rows = slice.map((product) => ({
    id: `menu:sku:${product.sku}`,
    title: product.nombre,
    description: `${product.presentacion} · ${moneyLine(product.precio, rate)}`,
  }));
  rows.push(...controls({
    moreId: more ? `menu:page:${slug(group)}:${page + 1}` : null,
  }));
  return listMenu(page ? `Más productos de ${group}:` : `Productos de ${group}:`, rows);
}

function fold(text) {
  return String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const CATEGORY_EMOJI = [
  [/granel/, '🧴'],
  [/viveres/, '🛒'],
  [/charcut/, '🧀'],
  [/verdura|fruta/, '🥬'],
  [/limpieza/, '🧼'],
  [/ferreter/, '🔧'],
  [/farmac/, '💊'],
  [/mascota/, '🐾'],
];

const CATEGORY_ORDER = [
  'víveres', 'charcutería', 'verduras y frutas', 'limpieza a granel', 'limpieza',
  'ferretería', 'farmacia', 'mascotas',
];

const SPLIT_RULES = [
  ['Farmacia', /\b(acetaminofen|atamel|loratadina|ibuprofeno|vitamina|omeprazol|curitas?)\b/],
  ['Limpieza', /\b(cloro|detergente|jabon|axion|suavizante|desinfectante|desengrasante|lavaplato|escoba)\b/],
  ['Ferretería', /\b(tornillos?|clavos?|bombillos?|martillos?|candados?|pintura|brochas?|destornillador|cintas?|cables?|pegamento|silicona|focos?|alambre|pilas?)\b/],
];

const NAME_ABBREV = {
  ace: 'aceite', arr: 'arroz', azc: 'azucar', har: 'harina', caf: 'cafe',
  pst: 'pasta', lch: 'leche', det: 'detergente',
};

const STAPLES = {
  viveres: ['aceite', 'arroz', 'harina', 'azúcar', 'café', 'pasta', 'leche'],
  charcuteria: ['queso', 'jamón', 'mortadela'],
  'verduras y frutas': ['tomate', 'papa', 'cebolla', 'plátano', 'cambur'],
  'limpieza a granel': ['ácido muriático', 'bicarbonato', 'suavizante', 'cloro', 'detergente', 'jabón'],
  limpieza: ['desinfectante', 'lavaplatos', 'papel higiénico', 'desengrasante', 'suavizante', 'cloro', 'detergente', 'jabón'],
  ferreteria: ['tornillo', 'clavo', 'bombillo', 'martillo'],
  farmacia: ['acetaminofén', 'ibuprofeno', 'loratadina'],
  mascotas: ['dog chow', 'gatsy', 'arena'],
};

function categoryEmoji(name) {
  const key = fold(name);
  return CATEGORY_EMOJI.find(([re]) => re.test(key))?.[1] || '•';
}

function stapleList(category) {
  return STAPLES[fold(category)] || STAPLES[fold(category).replace(/[^a-z ]/g, '')] || [];
}

function nameTokens(product) {
  const parts = fold(product?.nombre).split(/[^a-z0-9]+/).filter(Boolean);
  const expanded = NAME_ABBREV[parts[0]];
  return expanded ? [expanded, ...parts] : parts;
}

function hasWord(product, word) {
  const needle = fold(word);
  const bits = needle.split(' ').filter(Boolean);
  const tokens = nameTokens(product);
  if (bits.length > 1) return tokens.join(' ').includes(needle);
  return tokens.some((token) => token === needle || token === `${needle}s`);
}

/** Si la caja juntó varias secciones en un rótulo, cada producto vuelve a la suya. */
export function displayCategory(product) {
  const category = String(product?.categoria || 'Otros').trim();
  if (!category.includes('/')) return category;
  const blob = fold(`${product?.nombre || ''} ${product?.presentacion || ''}`);
  const padded = ` ${blob.replace(/[^a-z0-9]+/g, ' ')} `;
  for (const [label, re] of SPLIT_RULES) {
    if (re.test(padded)) return label;
  }
  const parts = category.split('/').map((part) => part.trim()).filter(Boolean);
  return parts.find((part) => /viver/i.test(part)) || parts[0] || 'Otros';
}

function inStock(item) {
  return item.stock == null || Number(item.stock) > 0;
}

function pickExamples(category, items, used) {
  const found = [];
  for (const staple of stapleList(category)) {
    if (used.has(fold(staple))) continue;
    if (items.some((item) => inStock(item) && hasWord(item, staple))) found.push(staple);
    if (found.length === 3) break;
  }
  return found;
}

function mergeLabel(names) {
  const sorted = [...names].sort((a, b) => fold(a).length - fold(b).length);
  const short = sorted[0];
  if (names.every((name) => fold(name).includes(fold(short)))) return short;
  return names.join(' y ');
}

function categoryRank(name) {
  const key = fold(name);
  const index = CATEGORY_ORDER.findIndex((item) => key.includes(fold(item)));
  return index === -1 ? CATEGORY_ORDER.length : index;
}

/** Un solo mensaje para pedir: una línea por categoría, con ejemplos reales. */
export function shoppingPrompt(products) {
  const list = (products || []).filter((product) => product?.nombre && product.categoria !== 'politica' && product.sku !== 'servicio-delivery');
  const groups = new Map();
  for (const product of list) {
    const category = displayCategory(product);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(product);
  }
  const used = new Set();
  const ranked = [...groups.entries()]
    .sort((a, b) => categoryRank(a[0]) - categoryRank(b[0]) || b[1].length - a[1].length);
  const rows = [];
  for (const [category, items] of ranked) {
    const available = stapleList(category).filter((word) => items.some((item) => inStock(item) && hasWord(item, word)));
    const examples = pickExamples(category, items, used);
    if (!examples.length) {
      const host = rows.find((row) => available.some((word) => row.examples.some((example) => fold(example) === fold(word))));
      if (host && !host.categories.includes(category)) host.categories.push(category);
      continue;
    }
    for (const example of examples) used.add(fold(example));
    const twin = rows.find((row) => row.examples.join('|') === examples.join('|'));
    if (twin) {
      if (!twin.categories.includes(category)) twin.categories.push(category);
      continue;
    }
    rows.push({ categories: [category], examples });
    if (rows.length === 8) break;
  }
  const lines = rows.map((row) => {
    const category = mergeLabel(row.categories);
    return `${categoryEmoji(category)} *${category}:* ${row.examples.join(', ')}`;
  });
  const closingWords = ['aceite', 'arroz', 'harina'].filter((word) => list.some((product) => hasWord(product, word)));
  const closing = closingWords.length
    ? `Escriba lo que necesita, por ejemplo: ${closingWords.join(', ')}.`
    : 'Escriba lo que necesita.';
  const text = [...lines, '', closing].join('\n').trim();
  return text.length <= 1024 ? text : `${text.slice(0, 1020).trim()}…`;
}

export function searchEntryMenu(products) {
  return buttonMenu(shoppingPrompt(products), [
    { id: 'menu:todo', title: LABELS.esTodo },
    { id: 'menu:mipedido', title: LABELS.miPedido },
    { id: 'menu:back', title: 'Volver' },
  ]);
}

export function draftOrderMenu() {
  return listMenu('Así va su pedido. ¿Qué desea hacer?', [
    { id: 'menu:pedido', title: LABELS.seguir },
    { id: 'menu:modificar', title: 'Modificar' },
    { id: 'menu:todo', title: LABELS.esTodo },
    { id: 'menu:back', title: LABELS.volver },
  ]);
}

export function matchMenu(products, rate = 0) {
  const rows = (products || []).slice(0, 8).map((product) => ({
    id: `menu:sku:${product.sku}`,
    title: product.nombre,
    description: `${product.presentacion} · ${moneyLine(product.precio, rate)}`,
  }));
  rows.push({ id: 'menu:buscar', title: LABELS.buscarOtra });
  rows.push({ id: 'menu:todo', title: LABELS.esTodo });
  return listMenu('Encontré estas opciones. ¿Cuál desea?', rows);
}

export function quantityMenu(productName) {
  return listMenu(`¿Cuántos de ${productName}?`, [
    { id: 'menu:qty:1', title: LABELS.cantidad1 },
    { id: 'menu:qty:2', title: LABELS.cantidad2 },
    { id: 'menu:qty:otra', title: LABELS.otraCantidad },
    { id: 'menu:back', title: LABELS.volver },
  ]);
}

export function modifyMenu(order) {
  const rows = (order?.items || []).slice(0, 6).map((item, index) => ({
    id: `menu:edit:${index}`,
    title: item.nombre,
    description: `Lleva ${item.cantidad}. Toque para cambiar la cantidad.`,
  }));
  rows.push({ id: 'menu:otro', title: LABELS.agregarOtro });
  rows.push({ id: 'menu:quitar', title: LABELS.quitar });
  rows.push({ id: 'menu:todo', title: LABELS.esTodo });
  rows.push({ id: 'menu:back', title: LABELS.volver });
  return listMenu('¿Qué desea modificar?', rows.slice(0, LIMITS.maxRows));
}

export function removeMenu(order) {
  const rows = (order?.items || []).slice(0, LIMITS.maxRows - 1).map((item, index) => ({
    id: `menu:drop:${index}`,
    title: item.nombre,
    description: `Quitar ${item.cantidad}`,
  }));
  rows.push({ id: 'menu:back', title: LABELS.volver });
  return listMenu('¿Cuál producto quito del pedido?', rows);
}

export function afterAddMenu() {
  return buttonMenu('¿Qué desea hacer ahora?', [
    { id: 'menu:otro', title: LABELS.agregarOtro },
    { id: 'menu:mipedido', title: LABELS.miPedido },
    { id: 'menu:todo', title: LABELS.esTodo },
  ]);
}

export function deliveryMenu(savedAddress) {
  if (savedAddress) {
    return listMenu('¿La enviamos a la dirección guardada?', [
      { id: 'menu:dir:usar', title: LABELS.usarDireccion, description: savedAddress },
      { id: 'menu:dir:otra', title: LABELS.otraDireccion },
      { id: 'menu:retiro', title: LABELS.retiro },
      { id: 'menu:back', title: LABELS.volver },
    ]);
  }
  return buttonMenu('¿Cómo lo entregamos?', [
    { id: 'menu:delivery', title: LABELS.delivery },
    { id: 'menu:retiro', title: LABELS.retiro },
    { id: 'menu:back', title: 'Volver' },
  ]);
}

export function boletaMenu() {
  return buttonMenu('Su boleta está lista. ¿Qué desea hacer?', [
    { id: 'menu:pague', title: LABELS.yaPague },
    { id: 'menu:modificar', title: LABELS.modificar },
    { id: 'menu:cancelar', title: LABELS.cancelar },
  ]);
}

export function advisorPaymentMenu(orderId) {
  return buttonMenu(`Pedido #${orderId}: ¿el pago está verificado?`, [
    { id: `pago:ok:${orderId}`, title: LABELS.pagoOk },
    { id: `pago:no:${orderId}`, title: LABELS.pagoNo },
  ]);
}

export function advisorStockMenu(orderId) {
  return buttonMenu(`Pedido #${orderId}: ¿hay ese producto?`, [
    { id: `stock:si:${orderId}`, title: LABELS.hay },
    { id: `stock:no:${orderId}`, title: LABELS.noHay },
  ]);
}

export function validateMenu(menu) {
  const errors = [];
  const options = menu?.options || [];
  const max = menu?.kind === 'buttons' ? LIMITS.maxButtons : LIMITS.maxRows;
  const titleMax = menu?.kind === 'buttons' ? LIMITS.buttonTitle : LIMITS.listTitle;
  if (options.length > max) errors.push(`más de ${max} opciones`);
  if (!options.length) errors.push('menú vacío');
  for (const row of options) {
    if (String(row.title || '').length > titleMax) errors.push(`título largo: ${row.title}`);
    if (String(row.description || '').length > LIMITS.listDescription) errors.push(`descripción larga: ${row.id}`);
    if (!row.id) errors.push('opción sin id');
  }
  return errors;
}

export function parseInteractive(message) {
  const button = message?.interactive?.button_reply;
  const list = message?.interactive?.list_reply;
  const id = button?.id || list?.id || null;
  if (!id) return null;
  return { id: String(id), title: String(button?.title || list?.title || '') };
}

export function choiceFromText(text, menu) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  if (/^(menu:|pago:|stock:)/.test(raw)) return raw;
  if (!menu?.options?.length || !/^\d{1,2}$/.test(raw)) return null;
  return menu.options[Number(raw) - 1]?.id || null;
}

/** Texto del menú sin la lista numerada ni los ids. El panel pinta botones aparte. */
export function menuSpeech(text) {
  return String(text || '')
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      return trimmed !== 'Responda con el número.' && !/^\d+\.\s/.test(trimmed);
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function renderMenuText(menu) {
  if (!menu?.options?.length) return '';
  const lines = [menu.body, ''];
  menu.options.forEach((row, index) => {
    const extra = row.description ? ` — ${row.description}` : '';
    lines.push(`${index + 1}. ${row.title}${extra}  [${row.id}]`);
  });
  lines.push('', 'Responda con el número.');
  return lines.join('\n');
}

/** Un solo texto: si la nota y el cuerpo del menú dicen lo mismo, no se repite. */
export function mergeMenuText(text, menu) {
  if (!menu?.options?.length) return String(text || '').trim();
  const note = String(text || '').trim();
  const body = String(menu.body || '').trim();
  const merged = !note
    ? body
    : (!body || note === body || note.includes(body) || body.includes(note))
      ? (note.length >= body.length ? note : body)
      : `${note}\n\n${body}`;
  return renderMenuText({ ...menu, body: merged });
}

export function withMenu(text, menu) {
  return mergeMenuText(text, menu);
}
