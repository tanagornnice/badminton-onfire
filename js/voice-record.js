// อัดเสียงจากไมค์ของเครื่อง — ไม่ส่งออกไปไหน ปิดไมค์ทันทีที่หยุด
const LEVEL_MS = 70;
const LIMIT_MS = 5000;   // ชื่อเดียว ลืมกดหยุดก็หยุดเอง

/** iPad: ไมค์กับลำโพงใช้โหมดเสียงคนละแบบ */
const session = (type) => { if (navigator.audioSession) navigator.audioSession.type = type; };

const micError = (err) => new Error({
  NotAllowedError: 'แอปยังใช้ไมค์ไม่ได้ เปิดสิทธิ์ไมโครโฟนให้แอปนี้ในการตั้งค่าของเครื่อง แล้วลองใหม่',
  NotFoundError: 'ไม่พบไมค์ในเครื่องนี้',
}[err?.name] ?? 'เปิดไมค์ไม่ได้ ปิดแอปอื่นที่ใช้ไมค์อยู่แล้วลองใหม่', { cause: err });

/**
 * เริ่มอัด
 * @param {{ onLevel:(v:number)=>void, onLimit:()=>void }} on onLevel = ความดัง 0–1, onLimit = ครบเวลาแล้ว
 * @returns {Promise<{ stop:()=>Promise<{rate:number, samples:Float32Array}>, cancel:()=>void }>}
 */
export async function startRecording({ onLevel, onLimit }) {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) throw new Error('เบราว์เซอร์นี้อัดเสียงไม่ได้ เปิดแอปจากหน้าโฮมหรือ Safari');
  session('play-and-record');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (err) { session('playback'); throw micError(err); }

  const ctx = new AudioContext();
  const meter = ctx.createAnalyser();
  meter.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(meter);
  const wave = new Float32Array(meter.fftSize);
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const ended = new Promise((resolve) => { recorder.onstop = resolve; });
  const levels = setInterval(() => {
    meter.getFloatTimeDomainData(wave);
    onLevel(Math.min(1, Math.sqrt(wave.reduce((s, x) => s + x * x, 0) / wave.length) * 5));
  }, LEVEL_MS);
  const limit = setTimeout(onLimit, LIMIT_MS);
  recorder.start();

  function micOff() {
    clearInterval(levels);
    clearTimeout(limit);
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }
  function close() { ctx.close(); session('playback'); }

  return {
    async stop() {
      micOff();
      try {
        await ended;
        const audio = await ctx.decodeAudioData(await new Blob(chunks, { type: recorder.mimeType }).arrayBuffer());
        return { rate: audio.sampleRate, samples: audio.getChannelData(0) };
      } catch (err) {
        throw new Error('อ่านเสียงที่อัดไม่ได้ ลองอัดใหม่', { cause: err });
      } finally { close(); }
    },
    cancel() { micOff(); close(); },
  };
}
