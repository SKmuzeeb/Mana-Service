import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { cleanPhoto } from '../src/lib/photo.ts';

const SECRET = 'HOME-ADDRESS-SECRET';
const noise = Buffer.from(Array.from({ length: 90 * 60 * 3 }, (_, i) => (i * 7919) % 251));
const picture = () => sharp(noise, { raw: { width: 90, height: 60, channels: 3 } }).withExif({ IFD0: { Copyright: SECRET }, IFD3: { GPSLatitudeRef: 'N' } }).withIccProfile('p3');
const kinds = { webp: () => picture().webp({ quality: 80 }), 'webp, lossless': () => picture().webp({ lossless: true }), 'webp, see-through': () => picture().ensureAlpha(0.5).webp(), png: () => picture().png(), jpg: () => picture().jpeg(), 'jpg, progressive': () => picture().jpeg({ progressive: true }) };

describe('photos', () => {
  it.each(Object.entries(kinds))('keeps the picture and drops everything private: %s', async (kind, make) => {
    const before = await make().toBuffer(), withTail = Buffer.concat([before, Buffer.from('<script>alert(1)</script>')]);
    expect(before.includes(SECRET)).toBe(true);
    const { ext, data } = cleanPhoto(withTail);
    expect(ext).toBe(kind.split(',')[0]);
    expect(data.includes(SECRET)).toBe(false); expect(data.includes('<script>')).toBe(false);
    const m = await sharp(data).metadata();
    expect([m.width, m.height, m.exif]).toEqual([90, 60, undefined]); expect(m.icc).toBeDefined();
    expect((await sharp(data).raw().toBuffer()).equals(await sharp(before).raw().toBuffer())).toBe(true); // not one pixel differs
  });
  it('refuses half pictures and other files, and always finishes', async () => {
    for (const make of Object.values(kinds)) {
      const whole = await make().toBuffer();
      for (const part of [3, 9, 13, 30, 0.5, 0.95]) expect(() => cleanPhoto(whole.subarray(0, part < 1 ? Math.floor(whole.length * part) : part))).toThrow();
      for (let i = 0; i < 400; i++) { const b = Buffer.from(whole); b[(i * 37) % Math.min(b.length, 900)] = (i * 91) % 256; try { cleanPhoto(b); } catch { /* refused, which is fine */ } }
    }
    for (const t of ['', '<svg onload="alert(1)"/>', 'GIF89a', 'RIFF\0\0\0\0WEBP', '\xff\xd8']) expect(() => cleanPhoto(Buffer.from(t, 'latin1'))).toThrow();
    const moving = await sharp({ create: { width: 8, height: 16, channels: 3, background: '#287A43' } }).webp().toBuffer();
    expect(cleanPhoto(moving).ext).toBe('webp');
  });
});
