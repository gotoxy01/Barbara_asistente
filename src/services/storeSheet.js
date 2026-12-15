import { query } from '../db/pool.js';

export const EMPTY_SHEET = {
  hours: '',
  address: '',
  pickup: '',
  payment_methods: '',
  gives_credit: false,
  returns_policy: '',
  delivery_zones: [],
  faq: [],
};

export async function getStoreProfile() {
  try {
    const { rows } = await query('SELECT hours, address, pickup, payment_methods, gives_credit, returns_policy, delivery_zones, faq FROM store_profile WHERE id = 1');
    if (!rows[0]) return { ...EMPTY_SHEET };
    return {
      ...EMPTY_SHEET,
      ...rows[0],
      gives_credit: Boolean(rows[0].gives_credit),
      delivery_zones: rows[0].delivery_zones || [],
      faq: rows[0].faq || [],
    };
  } catch {
    return { ...EMPTY_SHEET };
  }
}

export async function saveStoreProfile(patch = {}) {
  const current = await getStoreProfile();
  const next = { ...current, ...patch };
  await query(`
    INSERT INTO store_profile (id, hours, address, pickup, payment_methods, gives_credit, returns_policy, delivery_zones, faq, updated_at)
    VALUES (1, $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET
      hours = EXCLUDED.hours,
      address = EXCLUDED.address,
      pickup = EXCLUDED.pickup,
      payment_methods = EXCLUDED.payment_methods,
      gives_credit = EXCLUDED.gives_credit,
      returns_policy = EXCLUDED.returns_policy,
      delivery_zones = EXCLUDED.delivery_zones,
      faq = EXCLUDED.faq,
      updated_at = NOW()
  `, [
    next.hours || '',
    next.address || '',
    next.pickup || '',
    next.payment_methods || '',
    Boolean(next.gives_credit),
    next.returns_policy || '',
    JSON.stringify(next.delivery_zones || []),
    JSON.stringify(next.faq || []),
  ]);
  return getStoreProfile();
}

export function renderStoreSheet(sheet = EMPTY_SHEET) {
  const zones = (sheet.delivery_zones || []).map((zone) => `${zone.zona || zone.name}: $${Number(zone.precio || zone.usd || 0).toFixed(2)}`).join('; ');
  const faq = (sheet.faq || []).map((pair) => `P: ${pair.q}\nR: ${pair.a}`).join('\n');
  return [
    sheet.hours ? `Horario: ${sheet.hours}` : '',
    sheet.address ? `Dirección: ${sheet.address}` : '',
    sheet.pickup ? `Retiro: ${sheet.pickup}` : '',
    sheet.payment_methods ? `Pagos: ${sheet.payment_methods}` : '',
    `Crédito: ${sheet.gives_credit ? 'sí' : 'no'}`,
    sheet.returns_policy ? `Cambios: ${sheet.returns_policy}` : '',
    zones ? `Zonas de delivery: ${zones}` : '',
    faq ? `Preguntas frecuentes:\n${faq}` : '',
  ].filter(Boolean).join('\n');
}

/** Respuesta de la ficha, o handoff si pregunta algo que la ficha no tiene. */
export function answerFromSheet(text, sheet = EMPTY_SHEET) {
  const raw = String(text || '');
  const faq = (sheet.faq || []).find((pair) => pair?.q && raw.toLowerCase().includes(String(pair.q).toLowerCase().slice(0, 24)));
  if (faq?.a) return { answer: faq.a };
  if (/horario|a qu[eé] hora|abren|cierran/i.test(raw)) {
    return sheet.hours ? { answer: `Atendemos ${sheet.hours}.` } : { handoff: true };
  }
  if (/cr[eé]dito|fiado|f[ií]an/i.test(raw)) {
    return { answer: sheet.gives_credit ? 'Sí, damos crédito a clientes conocidos.' : 'No damos crédito.' };
  }
  if (/c[oó]mo pago|pago m[oó]vil|transferencia|m[eé]todos de pago/i.test(raw)) {
    return sheet.payment_methods ? { answer: sheet.payment_methods } : { handoff: true };
  }
  if (/d[oó]nde est[aá]n|direcci[oó]n|c[oó]mo llego/i.test(raw)) {
    return sheet.address ? { answer: sheet.address } : { handoff: true };
  }
  if (/devuelven|cambio|garant[ií]a/i.test(raw)) {
    return sheet.returns_policy ? { answer: sheet.returns_policy } : { handoff: true };
  }
  if (/zona|delivery|env[ií]o|flete/i.test(raw) && /precio|cu[aá]nto|cuesta/i.test(raw)) {
    const zones = sheet.delivery_zones || [];
    if (!zones.length) return { handoff: true };
    return { answer: zones.map((zone) => `${zone.zona || zone.name}: $${Number(zone.precio || zone.usd || 0).toFixed(2)}`).join('\n') };
  }
  return null;
}
