import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';

const path = process.argv[2];
if (!path) throw new Error('Usage: node scripts/inspect-mp4.mjs <path-to-mp4>');
const buffer = await readFile(path);
const stats = await stat(path);

function boxes(start, end) {
  const result = [];
  let offset = start;
  while (offset + 8 <= end) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    let header = 8;
    if (size === 1) { size = Number(buffer.readBigUInt64BE(offset + 8)); header = 16; }
    if (size === 0) size = end - offset;
    if (size < header || offset + size > end) break;
    result.push({ type, start: offset, end: offset + size, payload: offset + header });
    offset += size;
  }
  return result;
}

const child = (box, type) => boxes(box.payload, box.end).find((item) => item.type === type);
const moov = boxes(0, buffer.length).find((item) => item.type === 'moov');
if (!moov) throw new Error('MP4 has no moov box');
const tracks = [];
for (const trak of boxes(moov.payload, moov.end).filter((item) => item.type === 'trak')) {
  const tkhd = child(trak, 'tkhd');
  const mdia = child(trak, 'mdia');
  const hdlr = mdia && child(mdia, 'hdlr');
  const mdhd = mdia && child(mdia, 'mdhd');
  if (!tkhd || !mdia || !hdlr || !mdhd) continue;
  const handler = buffer.toString('ascii', hdlr.payload + 8, hdlr.payload + 12);
  const version = buffer.readUInt8(mdhd.payload);
  const timescale = buffer.readUInt32BE(mdhd.payload + (version === 1 ? 20 : 12));
  const durationUnits = version === 1 ? Number(buffer.readBigUInt64BE(mdhd.payload + 24)) : buffer.readUInt32BE(mdhd.payload + 16);
  const stbl = child(child(mdia, 'minf'), 'stbl');
  const stts = stbl && child(stbl, 'stts');
  let samples = 0;
  let sampleDurationUnits = 0;
  if (stts) {
    const entries = buffer.readUInt32BE(stts.payload + 4);
    for (let index = 0; index < entries; index += 1) {
      const count = buffer.readUInt32BE(stts.payload + 8 + index * 8);
      const delta = buffer.readUInt32BE(stts.payload + 12 + index * 8);
      samples += count; sampleDurationUnits += count * delta;
    }
  }
  tracks.push({
    handler,
    width: buffer.readUInt32BE(tkhd.end - 8) / 65536,
    height: buffer.readUInt32BE(tkhd.end - 4) / 65536,
    durationSeconds: durationUnits / timescale,
    frameRate: handler === 'vide' && sampleDurationUnits ? samples * timescale / sampleDurationUnits : undefined,
  });
}

console.log(JSON.stringify({
  path, bytes: stats.size,
  sha256: createHash('sha256').update(buffer).digest('hex').toUpperCase(),
  tracks,
  hasAudio: tracks.some((track) => track.handler === 'soun'),
}, null, 2));
