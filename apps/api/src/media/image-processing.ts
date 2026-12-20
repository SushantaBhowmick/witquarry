import sharp, { type Metadata } from 'sharp';

export const MEDIA_PURPOSES = [
  'USER_AVATAR',
  'AUTHOR_AVATAR',
  'CATEGORY_IMAGE',
  'ARTICLE_COVER',
  'ARTICLE_IMAGE',
] as const;
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number];

type ImageRule = { maxBytes: number; square: boolean; edge: number; minEdge: number };

const MB = 1024 * 1024;

export const IMAGE_RULES: Record<MediaPurpose, ImageRule> = {
  USER_AVATAR: { maxBytes: 2 * MB, square: true, edge: 512, minEdge: 64 },
  AUTHOR_AVATAR: { maxBytes: 2 * MB, square: true, edge: 512, minEdge: 64 },
  CATEGORY_IMAGE: { maxBytes: 5 * MB, square: false, edge: 1600, minEdge: 200 },
  ARTICLE_COVER: { maxBytes: 5 * MB, square: false, edge: 1600, minEdge: 200 },
  ARTICLE_IMAGE: { maxBytes: 5 * MB, square: false, edge: 1600, minEdge: 64 },
};

/** Decoded size cap so a small compressed file cannot expand into a huge bitmap. */
const MAX_INPUT_PIXELS = 40_000_000;
const MAX_INPUT_EDGE = 10_000;
const OUTPUT_QUALITY = 82;

export const OUTPUT_MIME = 'image/webp';

export type ImageProblem =
  | 'FILE_TOO_LARGE'
  | 'IMAGE_UNSUPPORTED'
  | 'IMAGE_MALFORMED'
  | 'IMAGE_ANIMATED'
  | 'IMAGE_TOO_SMALL'
  | 'IMAGE_TOO_LARGE';

export class ImageRejectedError extends Error {
  constructor(readonly problem: ImageProblem) {
    super(problem);
    this.name = 'ImageRejectedError';
  }
}

export type ProcessedImage = {
  buffer: Buffer;
  width: number;
  height: number;
  mimeType: typeof OUTPUT_MIME;
};

sharp.cache(false);

type SourceFormat = 'jpeg' | 'png' | 'webp';

/** Identifies the format from magic bytes; the client-declared type is ignored. */
export function sniffFormat(input: Buffer): SourceFormat | null {
  if (input.length >= 3 && input[0] === 0xff && input[1] === 0xd8 && input[2] === 0xff) {
    return 'jpeg';
  }
  if (
    input.length >= 8 &&
    input.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    input.length >= 12 &&
    input.toString('latin1', 0, 4) === 'RIFF' &&
    input.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/** APNG keeps a valid PNG signature; its animation control chunk precedes the image data. */
function isAnimatedPng(input: Buffer): boolean {
  const data = input.indexOf('IDAT', 8, 'latin1');
  const control = input.indexOf('acTL', 8, 'latin1');
  return control !== -1 && (data === -1 || control < data);
}

/**
 * Validates by content, auto-orients, strips metadata (EXIF, GPS, ICC comments)
 * and re-encodes to WebP. Throws ImageRejectedError with a user-safe problem code.
 */
export async function processImage(input: Buffer, purpose: MediaPurpose): Promise<ProcessedImage> {
  const rule = IMAGE_RULES[purpose];
  if (input.length > rule.maxBytes) {
    throw new ImageRejectedError('FILE_TOO_LARGE');
  }
  const format = sniffFormat(input);
  if (!format) {
    throw new ImageRejectedError('IMAGE_UNSUPPORTED');
  }
  if (format === 'png' && isAnimatedPng(input)) {
    throw new ImageRejectedError('IMAGE_ANIMATED');
  }

  const options = { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'warning' } as const;
  let metadata: Metadata;
  try {
    metadata = await sharp(input, options).metadata();
  } catch (error) {
    throw new ImageRejectedError(isPixelLimit(error) ? 'IMAGE_TOO_LARGE' : 'IMAGE_MALFORMED');
  }
  if (metadata.format !== format) {
    throw new ImageRejectedError('IMAGE_MALFORMED');
  }
  if ((metadata.pages ?? 1) > 1) {
    throw new ImageRejectedError('IMAGE_ANIMATED');
  }
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  if (width > MAX_INPUT_EDGE || height > MAX_INPUT_EDGE) {
    throw new ImageRejectedError('IMAGE_TOO_LARGE');
  }
  if (Math.min(width, height) < rule.minEdge) {
    throw new ImageRejectedError('IMAGE_TOO_SMALL');
  }

  const pipeline = sharp(input, options).rotate();
  if (rule.square) {
    const edge = Math.min(rule.edge, width, height);
    pipeline.resize(edge, edge, { fit: 'cover', position: 'centre' });
  } else {
    pipeline.resize(rule.edge, rule.edge, { fit: 'inside', withoutEnlargement: true });
  }

  try {
    const { data, info } = await pipeline
      .webp({ quality: OUTPUT_QUALITY })
      .toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height, mimeType: OUTPUT_MIME };
  } catch {
    throw new ImageRejectedError('IMAGE_MALFORMED');
  }
}

function isPixelLimit(error: unknown): boolean {
  return error instanceof Error && /pixel limit/i.test(error.message);
}
