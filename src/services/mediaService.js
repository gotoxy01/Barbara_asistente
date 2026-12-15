import { transcribeAudio } from './aiService.js';
import { recordUsage } from './usage.js';

export const MEDIA_FALLBACK = 'No pude leer eso. ¿Me lo escribe, por favor?';
const MAX_MEDIA_CHARS = 4_000_000;

export const VOICE_PREFIX = '[Nota de voz transcrita]';

/**
 * Convierte una nota de voz en el texto que procesará Bárbara.
 * @param {() => Promise<{ mimeType: string, data: string }|null>} download  descarga el audio en base64
 */
/** Audio o foto del cliente. Si falla, se le pide que lo escriba. */
export async function mediaToCustomerText({ mimeType, data, read }) {
  if (!data || String(data).length > MAX_MEDIA_CHARS) return { ok: false, text: MEDIA_FALLBACK };
  try {
    const transcript = await read({ mimeType, data });
    if (!transcript || transcript === '[inaudible]') return { ok: false, text: MEDIA_FALLBACK };
    await recordUsage({ kind: 'gemini_media', calls: 1 });
    const prefix = String(mimeType || '').startsWith('audio') ? VOICE_PREFIX : '[Lista en foto]';
    return { ok: true, text: `${prefix} ${transcript}` };
  } catch {
    return { ok: false, text: MEDIA_FALLBACK };
  }
}

export async function voiceNoteToText(download) {
  try {
    const audio = await download();
    const parsed = await mediaToCustomerText({
      mimeType: audio?.mimeType || 'audio/ogg',
      data: audio?.data,
      read: transcribeAudio,
    });
    return parsed.text;
  } catch (err) {
    console.error('No se pudo transcribir la nota de voz:', err.hint ?? err.message);
    return MEDIA_FALLBACK;
  }
}
