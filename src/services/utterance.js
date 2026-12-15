/** Parte un pedido dicho en texto libre. Las cantidades raras se resuelven aquí, no en el modelo. */

const NUMBER_WORDS = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6,
  siete: 7, ocho: 8, nueve: 9, diez: 10,
};

function fold(text) {
  return String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function numberWord(token) {
  const key = fold(token);
  if (NUMBER_WORDS[key] != null) return NUMBER_WORDS[key];
  const value = Number(String(token).replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function splitClauses(text) {
  return String(text || '')
    .split(/\n+|[,;]|\s+\by\b\s+|\s+\be\b\s+/i)
    .map((part) => part.replace(/^(dame|deme|quiero|ponme|anota|anote|agrega|agregue|m[aá]ndame|mandame|necesito)\s+/i, '').trim())
    .filter((part) => part.length > 1);
}

function cleanName(name) {
  let text = String(name || '').replace(/^(de|del|la|el|los|las|un|una)\s+/i, '').trim();
  if (/^(pan|la pan)$/i.test(fold(text))) text = 'harina pan';
  return text;
}

export function parseClause(clause) {
  let text = String(clause || '').trim();
  if (/cuartico|cuarto de kilo/i.test(text)) {
    return { qty: 0.25, unit: 'kg', name: cleanName(text.replace(/un cuartico de|cuartico de|cuarto de kilo de/gi, '')) };
  }
  if (/medio cart[oó]n/i.test(text)) {
    return { qty: 15, unit: 'un', name: cleanName(text.replace(/medio cart[oó]n de/gi, '')) };
  }
  if (/cart[oó]n de/i.test(text)) {
    return { qty: 30, unit: 'un', name: cleanName(text.replace(/un cart[oó]n de/gi, '')) };
  }
  if (/docena/i.test(text)) {
    const qty = /media docena/i.test(text) ? 6 : 12;
    return { qty, unit: 'un', name: cleanName(text.replace(/una media docena de|media docena de|una docena de|docena de/gi, '')) };
  }
  if (/\b(kilo|kg)\b/i.test(text)) {
    const qty = text.match(/(\d+(?:[.,]\d+)?)\s*(kilo|kg)/i);
    return {
      qty: qty ? Number(qty[1].replace(',', '.')) : 1,
      unit: 'kg',
      name: cleanName(text.replace(/(\d+(?:[.,]\d+)?\s*)?(kilos?|kg)\s+de\s+/i, '')),
    };
  }
  const lead = text.match(/^(\d+|[a-záéíóúñ]+)\s+(.+)$/i);
  if (lead && numberWord(lead[1])) {
    return { qty: numberWord(lead[1]), unit: 'un', name: cleanName(lead[2]) };
  }
  return { qty: 1, unit: 'un', name: cleanName(text) };
}

/** { action: 'add'|'remove'|'set', clauses: [{ qty, unit, name }] } */
export function parseUtterance(text) {
  const raw = String(text || '').trim();
  if (/^(quita|quiteme|qu[ií]te|elimina|saca)\b/i.test(raw)) {
    const rest = raw.replace(/^(quita|quiteme|qu[ií]te|elimina|saca)\s+(los|las|el|la)?\s*/i, '');
    return { action: 'remove', clauses: splitClauses(rest).map((part) => ({ ...parseClause(part), qty: null })) };
  }
  const better = raw.match(/^mejor\s+(\d+|[a-záéíóúñ]+)\s+(.+)$/i);
  if (better && numberWord(better[1])) {
    return { action: 'set', clauses: [{ qty: numberWord(better[1]), unit: 'un', name: cleanName(better[2]) }] };
  }
  return { action: 'add', clauses: splitClauses(raw).map(parseClause) };
}

export function needsFreeText(text) {
  const parsed = parseUtterance(text);
  if (parsed.action !== 'add') return true;
  if (parsed.clauses.length > 1) return true;
  if (/cuartico|cart[oó]n|docena|kilo|kg/i.test(text)) return true;
  return /^(dame|deme|quiero|ponme|anota|anote|agrega|agregue|m[aá]ndame|mandame|necesito|un|una|uno|dos|tres|cuatro|cinco|\d+)/i.test(String(text || '').trim());
}
