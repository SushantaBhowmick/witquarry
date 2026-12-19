import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import { ImageRejectedError, processImage, sniffFormat, type ImageProblem } from './image-processing.js';

function solid(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: { r: 21, g: 94, b: 99 } } });
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

async function rejected(input: Buffer, purpose: Parameters<typeof processImage>[1] = 'USER_AVATAR') {
  try {
    await processImage(input, purpose);
  } catch (error) {
    if (error instanceof ImageRejectedError) {
      return error.problem;
    }
    throw error;
  }
  throw new Error('expected the image to be rejected');
}

describe('processImage', () => {
  it('crops profile photos to a WebP square of at most 512px', async () => {
    const result = await processImage(await solid(900, 600).png().toBuffer(), 'USER_AVATAR');
    expect(result).toMatchObject({ width: 512, height: 512, mimeType: 'image/webp' });
    expect((await sharp(result.buffer).metadata()).format).toBe('webp');

    const small = await processImage(await solid(200, 300).jpeg().toBuffer(), 'AUTHOR_AVATAR');
    expect([small.width, small.height]).toEqual([200, 200]);
  });

  it('keeps the aspect ratio of category images without enlarging them', async () => {
    const wide = await processImage(await solid(3200, 1000).webp().toBuffer(), 'CATEGORY_IMAGE');
    expect([wide.width, wide.height]).toEqual([1600, 500]);
    const modest = await processImage(await solid(800, 400).png().toBuffer(), 'CATEGORY_IMAGE');
    expect([modest.width, modest.height]).toEqual([800, 400]);
  });

  it('applies EXIF orientation and strips metadata', async () => {
    const rotated = await solid(300, 200)
      .jpeg()
      .withMetadata({ orientation: 6, exif: { IFD0: { Copyright: 'Private camera data' } } })
      .toBuffer();
    expect((await sharp(rotated).metadata()).exif).toBeDefined();

    const result = await processImage(rotated, 'CATEGORY_IMAGE');
    const metadata = await sharp(result.buffer).metadata();
    expect([result.width, result.height]).toEqual([200, 300]);
    expect(metadata.exif).toBeUndefined();
    expect(metadata.orientation).toBeUndefined();
    expect(result.buffer.includes(Buffer.from('Private camera data'))).toBe(false);
  });

  it.each<[string, Buffer, ImageProblem]>([
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'IMAGE_UNSUPPORTED'],
    ['executable', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]), 'IMAGE_UNSUPPORTED'],
    ['HTML', Buffer.from('<!doctype html><html></html>'), 'IMAGE_UNSUPPORTED'],
    ['empty', Buffer.alloc(0), 'IMAGE_UNSUPPORTED'],
  ])('rejects %s content by its bytes', async (_label, input, problem) => {
    expect(await rejected(input)).toBe(problem);
  });

  it('rejects GIF even when renamed', async () => {
    const gif = await solid(100, 100).gif().toBuffer();
    expect(sniffFormat(gif)).toBeNull();
    expect(await rejected(gif)).toBe('IMAGE_UNSUPPORTED');
  });

  it('rejects truncated or corrupted images', async () => {
    const jpeg = await solid(400, 400).jpeg().toBuffer();
    expect(await rejected(jpeg.subarray(0, Math.floor(jpeg.length / 2)))).toBe('IMAGE_MALFORMED');
    expect(await rejected(Buffer.concat([jpeg.subarray(0, 3), Buffer.alloc(500, 7)]))).toBe(
      'IMAGE_MALFORMED',
    );
  });

  it('rejects animated WebP and APNG', async () => {
    const red = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 200, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    const teal = await solid(100, 100).png().toBuffer();
    const gif = await sharp([red, teal], { join: { animated: true } }).gif().toBuffer();
    const animated = await sharp(gif, { animated: true }).webp().toBuffer();
    expect((await sharp(animated).metadata()).pages).toBe(2);
    expect(await rejected(animated)).toBe('IMAGE_ANIMATED');

    const png = await solid(100, 100).png().toBuffer();
    const ihdrEnd = 8 + 25;
    const apng = Buffer.concat([
      png.subarray(0, ihdrEnd),
      chunk('acTL', Buffer.from([0, 0, 0, 2, 0, 0, 0, 0])),
      png.subarray(ihdrEnd),
    ]);
    expect(await rejected(apng)).toBe('IMAGE_ANIMATED');
  });

  it('enforces byte limits before decoding', async () => {
    const oversized = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2 * 1024 * 1024)]);
    expect(await rejected(oversized, 'USER_AVATAR')).toBe('FILE_TOO_LARGE');
    const category = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(5 * 1024 * 1024)]);
    expect(await rejected(category, 'CATEGORY_IMAGE')).toBe('FILE_TOO_LARGE');
  });

  it('rejects images that are too small or claim huge dimensions', async () => {
    expect(await rejected(await solid(40, 40).png().toBuffer())).toBe('IMAGE_TOO_SMALL');

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(60_000, 0);
    ihdr.writeUInt32BE(60_000, 4);
    ihdr.set([8, 2, 0, 0, 0], 8);
    const bomb = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])),
      chunk('IEND', Buffer.alloc(0)),
    ]);
    expect(['IMAGE_TOO_LARGE', 'IMAGE_MALFORMED']).toContain(await rejected(bomb));
  });
});
