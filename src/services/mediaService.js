import { transcribeAudio } from './aiService.js';
import { recordUsage } from './usage.js';

export const MEDIA_FALLBACK = 'No pude leer eso. ¿Me lo escribe, por favor?';
const MAX_MEDIA_CHARS = 4_000_000;

export const VOICE_PREFIX = '[Nota de voz transcrita]';
const UNREADABLE_AUDIO =
  '[El cliente envió una nota de voz que no se pudo entender; pídale amablemente que la repita o que escriba su consulta]';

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
    if (!audio?.data) return UNREADABLE_AUDIO;
    const transcript = await transcribeAudio(audio);
    return transcript ? `${VOICE_PREFIX} ${transcript}` : UNREADABLE_AUDIO;
  } catch (err) {
    console.error('No se pudo transcribir la nota de voz:', err.hint ?? err.message);
    return UNREADABLE_AUDIO;
  }
}
