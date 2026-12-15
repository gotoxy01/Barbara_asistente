/** Un monto en la respuesta tiene que haber salido de una herramienta. */
export function ungroundedPrices(reply, toolCalls = []) {
  const blob = JSON.stringify(toolCalls || []);
  const amounts = String(reply || '').match(/\$\s*\d+(?:[.,]\d{1,2})?/g) || [];
  return amounts.filter((amount) => {
    const digits = amount.replace(/[^\d.,]/g, '').replace(',', '.');
    const loose = String(Number(digits));
    return !blob.includes(digits) && !blob.includes(loose) && !blob.includes(amount);
  });
}

export function groundedReply(reply, toolCalls = []) {
  if (!ungroundedPrices(reply, toolCalls).length) return reply;
  return 'Le confirmo el precio con el sistema antes de decirle un monto. ¿Qué producto desea?';
}
