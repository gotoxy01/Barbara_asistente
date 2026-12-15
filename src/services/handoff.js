export const HANDOFF_REPLY = 'Déjeme consultarlo con un compañero, ya le escribe 🙏';

export function handoffReason(text) {
  const raw = String(text || '');
  if (/hablar con (una persona|alguien|un asesor|asesor)|persona real|quiero un humano/i.test(raw)) return 'pidió una persona';
  if (/no sirve|p[eé]simo|molesto|harta|harto|queja|reclamo/i.test(raw)) return 'cliente molesto';
  return null;
}

export function handoffSummary({ name, phone, reason, cart, lastMessages }) {
  const items = (cart || []).map((item) => `${item.cantidad} x ${item.nombre}`).join(', ') || 'sin productos';
  const tail = (lastMessages || []).slice(-4).join('\n');
  return [
    `Pase a una persona: ${reason}`,
    `Cliente: ${name || 'Sin nombre'} (+${phone})`,
    `Pedido: ${items}`,
    tail ? `Últimos mensajes:\n${tail}` : '',
  ].filter(Boolean).join('\n');
}
