// Photos are made small by the Admin's browser, so the server needs no picture library: the one that runs on every system
// needs more memory than our small server has. Here each photo is checked piece by piece and copied without anything
// that is not the picture itself: the GPS position, camera details, comments and whatever stands after its end.
const WEBP = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ICCP']), PNG = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'pHYs']);
const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const bad = () => new Error('Not a whole JPEG, PNG or WebP picture');

function webp(b: Buffer) {
  const end = 8 + b.readUInt32LE(4), keep: Buffer[] = []; let picture = false;
  if (end > b.length) throw bad();
  for (let at = 12; at < end;) {
    const name = b.toString('latin1', at, at + 4), size = b.readUInt32LE(at + 4), next = at + 8 + size + (size % 2);
    if (next > end) throw bad();
    if (WEBP.has(name)) {
      const part = Buffer.from(b.subarray(at, next));
      if (name === 'VP8X') { if (size < 10 || part[8]! & 0x02) throw bad(); /* moving pictures */ part[8]! &= ~0x0c; /* says "has EXIF, has XMP" */ }
      keep.push(part); picture ||= name === 'VP8 ' || name === 'VP8L';
    }
    at = next;
  }
  if (!picture) throw bad();
  const body = Buffer.concat(keep), head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'); head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}
function png(b: Buffer) {
  const keep: Buffer[] = [PNG_START]; let picture = false;
  for (let at = 8; ;) {
    const size = b.readUInt32BE(at), name = b.toString('latin1', at + 4, at + 8), next = at + 12 + size;
    if (next > b.length || (at === 8) !== (name === 'IHDR')) throw bad();
    if (PNG.has(name)) keep.push(b.subarray(at, next));
    picture ||= name === 'IDAT'; at = next;
    if (name === 'IEND') { if (!picture) throw bad(); return Buffer.concat(keep); }
  }
}
function jpeg(b: Buffer) {
  const keep: Buffer[] = [b.subarray(0, 2)]; let picture = false;
  for (let at = 2; ;) {
    if (b.readUInt8(at) !== 0xff) throw bad();
    const mark = b.readUInt8(at + 1);
    if (mark === 0xff) { at++; continue; } // filling
    if (mark === 0xd9) { if (!picture) throw bad(); return Buffer.concat([...keep, b.subarray(at, at + 2)]); }
    let next = at + 2 + b.readUInt16BE(at + 2);
    if (next > b.length) throw bad();
    if (mark === 0xda) { // the picture runs on until the next mark
      picture = true;
      while (b.readUInt8(next) !== 0xff || b.readUInt8(next + 1) === 0 || (b[next + 1]! >= 0xd0 && b[next + 1]! <= 0xd7)) next++;
    }
    const colours = mark === 0xe2 && b.toString('latin1', at + 4, at + 15) === 'ICC_PROFILE';
    if (!(mark >= 0xe0 && mark <= 0xef) && mark !== 0xfe || mark === 0xe0 || mark === 0xee || colours) keep.push(b.subarray(at, next));
    at = next;
  }
}
/** Looks at the real content, not the file's name. Throws for anything that is not a whole picture. */
export function cleanPhoto(b: Buffer): { ext: 'webp' | 'png' | 'jpg'; type: string; data: Buffer; clear?: boolean } {
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') { const data = webp(b); return { ext: 'webp', type: 'image/webp', data, clear: data.toString('latin1', 12, 16) === 'VP8X' && !!(data[20]! & 0x10) }; }
  if (b.subarray(0, 8).equals(PNG_START)) return { ext: 'png', type: 'image/png', data: png(b) };
  if (b[0] === 0xff && b[1] === 0xd8) return { ext: 'jpg', type: 'image/jpeg', data: jpeg(b) };
  throw bad();
}
