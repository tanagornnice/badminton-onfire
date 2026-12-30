// ขอเสียงจาก Google (Gemini TTS ผ่าน Firebase AI Logic) — ส่งเฉพาะข้อความของชิ้นนั้น ไม่แนบอย่างอื่น
import { app, loadAI } from './firebase.js';
import { readWav, tidy } from './voice-audio.js';

const MODEL = 'gemini-3.8-flash-tts';
const TIMEOUT_MS = 40_000;

// SDK ใช้ AbortSignal.any ซึ่ง iPadOS ก่อน 17.4 ไม่มี — แอปส่งสัญญาณเดียว (หมดเวลา) จึงคืนตัวนั้นได้เลย
AbortSignal.any ??= (signals) => signals.at(-1);

const bytesOf = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/** @returns {Promise<{rate:number, pcm:Int16Array}>} ตอบมาแต่ใช้ไม่ได้ = error ที่มี noAudio */
export async function makeVoice(say, voiceName) {
  const { getAI, getGenerativeModel, GoogleAIBackend } = await loadAI();
  const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
    model: MODEL,
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } }, languageCode: 'th-TH' } },
  });
  const { response } = await model.generateContent(say, { timeout: TIMEOUT_MS });
  try {
    return tidy(readWav(bytesOf(response.inlineDataParts()[0].inlineData.data)));
  } catch (err) {
    throw Object.assign(new Error('Google ตอบมาแต่ไม่มีเสียงที่ใช้ได้', { cause: err }), { noAudio: true });
  }
}
