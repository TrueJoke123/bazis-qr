// Видеофайл MP4 (H.264) прямо в браузере: кодирует WebCodecs, контейнер собираем сами — библиотека не нужна.
const u32 = v => [v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255], u16 = v => [v >>> 8 & 255, v & 255], str = s => [...s].map(c => c.charCodeAt(0));
const cat = l => { const n = l.reduce((a, x) => a + x.length, 0), o = new Uint8Array(n); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
const box = (t, ...b) => { const d = cat(b); return cat([u32(d.length + 8), str(t), d]); }, full = (t, v, f, ...b) => box(t, [v, f >> 16 & 255, f >> 8 & 255, f & 255], ...b);
const Z = n => new Uint8Array(n), MATRIX = [65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000].flatMap(u32);

// samples: [{ data: Uint8Array, key }] подряд с одной частотой; avcC — описание потока от кодировщика
export function muxMp4({ samples, avcC, w, h, fps, color }) {
  const D = 1000, dur = samples.length * D, scale = fps * D, ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'));
  const NC = { bt709: 1, smpte170m: 6, bt470bg: 5, 'iec61966-2-1': 13, rgb: 0 }, c = color && color.primaries ? [box('colr', str('nclx'), u16(NC[color.primaries] ?? 1), u16(NC[color.transfer] ?? 1), u16(NC[color.matrix] ?? 1), [color.fullRange ? 128 : 0])] : [];
  const avc1 = box('avc1', Z(6), u16(1), Z(16), u16(w), u16(h), u32(0x480000), u32(0x480000), Z(4), u16(1), Z(32), u16(24), [255, 255], box('avcC', avcC), ...c);
  const keys = samples.map((s, i) => s.key ? i + 1 : 0).filter(Boolean);
  const moov = off => box('moov', full('mvhd', 0, 0, Z(8), u32(scale), u32(dur), u32(65536), u16(256), Z(10), MATRIX, Z(24), u32(2)),
    box('trak', full('tkhd', 0, 3, Z(8), u32(1), Z(4), u32(dur), Z(16), MATRIX, u32(w * 65536), u32(h * 65536)),
      box('mdia', full('mdhd', 0, 0, Z(8), u32(scale), u32(dur), u16(0x55c4), Z(2)), full('hdlr', 0, 0, Z(4), str('vide'), Z(12), str('KONTUR\0')),
        box('minf', full('vmhd', 0, 1, Z(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl', full('stsd', 0, 0, u32(1), avc1), full('stts', 0, 0, u32(1), u32(samples.length), u32(D)), full('stss', 0, 0, u32(keys.length), keys.flatMap(u32)),
            full('stsc', 0, 0, u32(1), u32(1), u32(samples.length), u32(1)), full('stsz', 0, 0, u32(0), u32(samples.length), samples.flatMap(s => u32(s.data.length))), full('stco', 0, 0, u32(1), u32(off)))))));
  const m = moov(ftyp.length + moov(0).length + 8), n = samples.reduce((a, s) => a + s.data.length, 0);
  return new Blob([ftyp, m, new Uint8Array([...u32(n + 8), ...str('mdat')]), ...samples.map(s => s.data)], { type: 'video/mp4' });
}
// Кодировщик: add(canvas) по кадру, finish() → Blob. null — браузер не умеет записывать H.264.
export async function mp4Writer(w, h, fps, bitrate) {
  if (!window.VideoEncoder || !window.VideoFrame) return null;
  let cfg = null;
  for (const codec of ['avc1.640033', 'avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f']) {
    const c = { codec, width: w, height: h, bitrate, framerate: fps, avc: { format: 'avc' }, latencyMode: 'quality' };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) { cfg = c; break; } } catch { /* следующий вариант */ }
  }
  if (!cfg) return null;
  const samples = []; let avcC = null, color = null, err = null, n = 0;
  const enc = new VideoEncoder({ error: e => { err = e; }, output: (chunk, meta) => {
    const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, key: chunk.type === 'key' });
    const d = meta && meta.decoderConfig; if (d && d.description && !avcC) { avcC = new Uint8Array(d.description instanceof ArrayBuffer ? d.description : d.description.buffer.slice(d.description.byteOffset, d.description.byteOffset + d.description.byteLength)); color = d.colorSpace; }
  } });
  enc.configure(cfg);
  return {
    async add(canvas) {
      if (err) throw err;
      const f = new VideoFrame(canvas, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) });
      try { enc.encode(f, { keyFrame: n % (fps * 2) === 0 }); } finally { f.close(); } n++;
      while (enc.encodeQueueSize > 6 && !err) await new Promise(r => setTimeout(r, 5));
    },
    async finish() { await enc.flush(); enc.close(); if (err) throw err; if (!avcC || !samples.length) throw new Error('видео не записалось'); return muxMp4({ samples, avcC, w, h, fps, color }); },
    cancel() { try { enc.close(); } catch { /* уже закрыт */ } },
  };
}
