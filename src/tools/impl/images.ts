/**
 * Image facts read from the file header, without decoding the image: type
 * (from the content, not the name), dimensions, and format details.
 */
import { tm } from '../../i18n/messages';
import { ToolError, type Bytes, type SummaryItem } from '../../core/types';
import { formatNumber } from '../../core/values';

export interface ImageFacts {
  type: string;
  format: string;
  width?: number;
  height?: number;
  details: SummaryItem[];
}

const ascii = (b: Uint8Array, start: number, len: number) => String.fromCharCode(...b.subarray(start, start + len));
const be16 = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const be32 = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const le16 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const le24 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const le32s = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24);

const yes = () => tm('tools.code.images.yes', 'yes');
const no = () => tm('tools.code.images.no', 'no');
const greyscale = () => tm('tools.code.images.greyscale', 'greyscale');
const frames = (n: number) => tm('tools.code.images.frames', 'yes, {{n}} frames', { n: formatNumber(n) });
function pngColour(type: number): string {
  switch (type) {
    case 0:
      return greyscale();
    case 2:
      return 'RGB';
    case 3:
      return tm('tools.code.images.indexed', 'indexed (palette)');
    case 4:
      return tm('tools.code.images.greyscaleAlpha', 'greyscale with alpha');
    case 6:
      return tm('tools.code.images.rgbAlpha', 'RGB with alpha');
    default:
      return tm('tools.code.images.type', 'type {{type}}', { type });
  }
}

function png(b: Uint8Array): ImageFacts {
  const details: SummaryItem[] = [
    { label: tm('tools.code.images.bitDepth', 'Bit depth'), value: tm('tools.code.images.bitsPerChannel', '{{bits}} bits per channel', { bits: b[24] }) },
    { label: tm('tools.code.images.colour', 'Colour'), value: pngColour(b[25]!) },
    { label: tm('tools.code.images.interlaced', 'Interlaced'), value: b[28] === 1 ? tm('tools.code.images.adam7', 'yes (Adam7)') : no() },
  ];
  // Walk the chunks: an acTL chunk before the image data makes it an animated PNG.
  for (let i = 8; i + 8 <= b.length; ) {
    const len = be32(b, i);
    const type = ascii(b, i + 4, 4);
    if (type === 'acTL') details.push({ label: tm('tools.code.images.animated', 'Animated'), value: tm('tools.code.images.apng', 'yes, {{n}} frames (APNG)', { n: formatNumber(be32(b, i + 8)) }) });
    if (type === 'IDAT' || type === 'IEND') break;
    i += 12 + len;
  }
  return { type: 'image/png', format: 'PNG', width: be32(b, 16), height: be32(b, 20), details };
}

function exifOrientation(b: Uint8Array, start: number, end: number): number | undefined {
  // APP1 "Exif\0\0" then a TIFF header; find tag 0x0112 in IFD0.
  if (ascii(b, start, 6) !== 'Exif\0\0') return undefined;
  const t = start + 6;
  const little = ascii(b, t, 2) === 'II';
  const u16 = (i: number) => (little ? le16(b, i) : be16(b, i));
  const u32 = (i: number) => (little ? (le16(b, i) | (le16(b, i + 2) << 16)) >>> 0 : be32(b, i));
  const ifd = t + u32(t + 4);
  if (ifd + 2 > end) return undefined;
  const count = u16(ifd);
  for (let k = 0; k < count; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > end) break;
    if (u16(e) === 0x0112) return u16(e + 8);
  }
  return undefined;
}

function jpeg(b: Uint8Array): ImageFacts {
  let i = 2;
  let orientation: number | undefined;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new ToolError(tm('tools.code.images.jpegFileDamaged', 'This JPEG file is damaged: a segment marker is missing.'));
    const marker = b[i + 1]!;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) {
      i += marker === 0xff ? 1 : 2;
      continue;
    }
    const len = be16(b, i + 2);
    if (marker === 0xe1) orientation ??= exifOrientation(b, i + 4, i + 2 + len);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = be16(b, i + 5);
      const width = be16(b, i + 7);
      const components = b[i + 9]!;
      const details: SummaryItem[] = [
        { label: tm('tools.code.images.encoding', 'Encoding'), value: marker === 0xc2 || marker === 0xc6 || marker === 0xca || marker === 0xce ? tm('tools.code.images.progressive', 'progressive') : tm('tools.code.images.baseline', 'baseline') },
        { label: tm('tools.code.images.colour', 'Colour'), value: components === 1 ? greyscale() : components === 3 ? tm('tools.code.images.ycbcr', 'YCbCr (colour)') : components === 4 ? 'CMYK' : tm('tools.code.images.components', '{{n}} components', { n: components }) },
      ];
      if (orientation && orientation !== 1) {
        const turned = orientation >= 5;
        details.push({ label: tm('tools.code.images.exifOrientation', 'EXIF orientation'), value: `${orientation}`, note: turned ? tm('tools.code.images.rotated', 'shown rotated, as {{size}}', { size: `${formatNumber(height)} × ${formatNumber(width)}` }) : tm('tools.code.images.flipped', 'shown flipped or rotated 180°') });
      }
      return { type: 'image/jpeg', format: 'JPEG', width, height, details };
    }
    if (marker === 0xda) break;
    i += 2 + len;
  }
  throw new ToolError(tm('tools.code.images.jpegFileHas', 'This JPEG file has no frame header, so its size cannot be read.'));
}

function gif(b: Uint8Array): ImageFacts {
  let count = 0;
  let i = 13 + (b[10]! & 0x80 ? 3 * 2 ** ((b[10]! & 7) + 1) : 0);
  const skipBlocks = () => {
    while (i < b.length && b[i] !== 0) i += b[i]! + 1;
    i++;
  };
  while (i < b.length) {
    const block = b[i]!;
    if (block === 0x3b) break;
    if (block === 0x21) {
      i += 2;
      skipBlocks();
    } else if (block === 0x2c) {
      count++;
      const flags = b[i + 9]!;
      i += 10 + (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0) + 1;
      skipBlocks();
    } else break;
  }
  return { type: 'image/gif', format: `GIF (${ascii(b, 3, 3)})`, width: le16(b, 6), height: le16(b, 8), details: [{ label: tm('tools.code.images.animated', 'Animated'), value: count > 1 ? frames(count) : no() }] };
}

function webp(b: Uint8Array): ImageFacts {
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8 ') return { type: 'image/webp', format: 'WebP (lossy)', width: le16(b, 26) & 0x3fff, height: le16(b, 28) & 0x3fff, details: [] };
  if (chunk === 'VP8L') {
    const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
    return { type: 'image/webp', format: 'WebP (lossless)', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, details: [] };
  }
  if (chunk === 'VP8X') {
    const flags = b[20]!;
    return {
      type: 'image/webp',
      format: 'WebP (extended)',
      width: le24(b, 24) + 1,
      height: le24(b, 27) + 1,
      details: [
        { label: tm('tools.code.images.animated', 'Animated'), value: flags & 0x02 ? yes() : no() },
        { label: tm('tools.code.images.transparency', 'Transparency'), value: flags & 0x10 ? yes() : no() },
      ],
    };
  }
  throw new ToolError(tm('tools.code.images.webpFileHas', 'This WebP file has an unknown structure.'));
}

function heif(b: Uint8Array, brand: string): ImageFacts {
  const avif = brand.startsWith('avi');
  // The first "ispe" (image spatial extents) property holds the size.
  for (let i = 0; i + 16 <= b.length && i < 1 << 20; i++) {
    if (b[i] === 0x69 && ascii(b, i, 4) === 'ispe') {
      return { type: avif ? 'image/avif' : 'image/heic', format: avif ? 'AVIF' : 'HEIC/HEIF', width: be32(b, i + 8), height: be32(b, i + 12), details: [{ label: tm('tools.code.images.brand', 'Brand'), value: brand.trim() }] };
    }
  }
  return { type: avif ? 'image/avif' : 'image/heic', format: avif ? 'AVIF' : 'HEIC/HEIF', details: [{ label: tm('tools.code.images.brand', 'Brand'), value: brand.trim() }] };
}

function svg(text: string): ImageFacts {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
  const attr = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1];
  const num = (v: string | undefined) => (v && /^\s*[\d.]+\s*(px)?\s*$/.test(v) ? Number.parseFloat(v) : undefined);
  const viewBox = attr('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const width = num(attr('width')) ?? viewBox?.[2];
  const height = num(attr('height')) ?? viewBox?.[3];
  const details: SummaryItem[] = [{ label: tm('tools.code.images.kind', 'Kind'), value: tm('tools.code.images.vector', 'vector: scales to any size') }];
  if (attr('viewBox')) details.push({ label: tm('tools.code.images.viewbox', 'viewBox'), value: attr('viewBox')! });
  if (/<script\b|\son\w+\s*=/i.test(text)) details.push({ label: tm('tools.code.images.scripts', 'Scripts'), value: yes(), note: tm('tools.code.images.svgContainsScripts', 'this SVG contains scripts or event handlers') });
  return { type: 'image/svg+xml', format: 'SVG', ...(width ? { width } : {}), ...(height ? { height } : {}), details };
}

export function detectImage(b: Uint8Array): ImageFacts | null {
  if (b.length >= 24 && be32(b, 0) === 0x89504e47 && be32(b, 4) === 0x0d0a1a0a) return png(b);
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return jpeg(b);
  if (b.length >= 10 && ascii(b, 0, 4) === 'GIF8') return gif(b);
  if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return webp(b);
  if (b.length >= 30 && ascii(b, 0, 2) === 'BM') {
    return { type: 'image/bmp', format: 'BMP', width: Math.abs(le32s(b, 18)), height: Math.abs(le32s(b, 22)), details: [{ label: tm('tools.code.images.bitDepth', 'Bit depth'), value: tm('tools.code.images.bitsPerPixel', '{{bits}} bits per pixel', { bits: le16(b, 28) }) }] };
  }
  if (b.length >= 22 && be32(b, 0) === 0x00000100) {
    const count = le16(b, 4);
    return { type: 'image/x-icon', format: 'ICO', width: b[6] || 256, height: b[7] || 256, details: [{ label: tm('tools.code.images.imagesFile', 'Images in the file'), value: formatNumber(count), note: tm('tools.code.images.sizeShownFirst', 'the size shown is the first') }] };
  }
  if (b.length >= 12 && ascii(b, 4, 4) === 'ftyp') {
    const brand = ascii(b, 8, 4);
    if (/^(avif|avis|heic|heix|hevc|mif1|msf1)$/.test(brand)) return heif(b, brand);
  }
  if (b.length >= 4 && (ascii(b, 0, 4) === 'II*\0' || ascii(b, 0, 4) === 'MM\0*')) return { type: 'image/tiff', format: 'TIFF', details: [] };
  if (startsWithSvg(new TextDecoder().decode(b.subarray(0, 1 << 16)))) return svg(new TextDecoder().decode(b.subarray(0, 1 << 20)));
  return null;
}

/**
 * Whether the text's root element is <svg>, after any XML prolog: the XML
 * declaration, processing instructions (such as xml-stylesheet), comments of
 * any length, and a DOCTYPE, including one with an internal subset in
 * brackets, as Adobe Illustrator writes.
 */
function startsWithSvg(text: string): boolean {
  let i = 0;
  const skipSpace = () => {
    while (i < text.length && /[\s﻿]/.test(text[i]!)) i++;
  };
  for (;;) {
    skipSpace();
    if (text.startsWith('<?', i)) {
      const end = text.indexOf('?>', i + 2);
      if (end < 0) return false;
      i = end + 2;
    } else if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      if (end < 0) return false;
      i = end + 3;
    } else if (/^<!DOCTYPE\b/i.test(text.slice(i, i + 9))) {
      // Up to the closing ">", skipping quoted strings and the [ … ] internal subset.
      let depth = 0;
      let quote = '';
      for (i += 9; i < text.length; i++) {
        const c = text[i]!;
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '[') depth++;
        else if (c === ']') depth--;
        else if (c === '>' && depth <= 0) break;
      }
      if (i >= text.length) return false;
      i++;
    } else return /^<([\w.-]+:)?svg[\s>/]/i.test(text.slice(i, i + 64));
  }
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

export function imageInfo(input: Bytes): SummaryItem[] {
  const facts = detectImage(input.bytes);
  if (!facts)
    throw new ToolError(
      input.type
        ? tm('tools.code.images.notImageSays', 'This does not look like an image (the file says {{type}}): no PNG, JPEG, GIF, WebP, BMP, ICO, AVIF, HEIC, TIFF or SVG header was found.', { type: input.type })
        : tm('tools.code.images.notImage', 'This does not look like an image: no PNG, JPEG, GIF, WebP, BMP, ICO, AVIF, HEIC, TIFF or SVG header was found.'),
    );
  const items: SummaryItem[] = [{ label: tm('tools.code.images.format', 'Format'), value: facts.format, ...(input.type && input.type !== facts.type ? { note: tm('tools.code.images.fileSays', 'the file says {{type}}', { type: input.type }) } : {}) }];
  if (facts.width && facts.height) {
    const g = gcd(Math.round(facts.width), Math.round(facts.height)) || 1;
    items.push(
      { label: tm('tools.code.images.dimensions', 'Dimensions'), value: `${formatNumber(facts.width)} × ${formatNumber(facts.height)} px` },
      { label: tm('tools.code.images.aspectRatio', 'Aspect ratio'), value: `${formatNumber(Math.round(facts.width) / g)} : ${formatNumber(Math.round(facts.height) / g)}`, note: formatNumber(facts.width / facts.height, 4) },
      { label: tm('tools.code.images.megapixels', 'Megapixels'), value: formatNumber((facts.width * facts.height) / 1e6, 3) },
    );
  }
  items.push(...facts.details, { label: tm('tools.code.images.fileSize', 'File size'), value: tm('tools.code.images.bytes', '{{n}} bytes', { n: formatNumber(input.bytes.length) }) }, { label: tm('tools.code.images.mediaType', 'Media type'), value: facts.type });
  return items;
}

const CHUNK = 0x8000;
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

export function imageToBase64(input: Bytes, format: string): string {
  const type = detectImage(input.bytes)?.type ?? input.type ?? 'application/octet-stream';
  const b64 = toBase64(input.bytes);
  const url = `data:${type || 'application/octet-stream'};base64,${b64}`;
  switch (format) {
    case 'base64':
      return b64;
    case 'css':
      return `background-image: url("${url}");`;
    case 'html':
      return `<img src="${url}" alt="">`;
    default:
      return url;
  }
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/x-icon': 'ico', 'image/avif': 'avif', 'image/heic': 'heic', 'image/tiff': 'tif', 'image/svg+xml': 'svg' };

export function base64ToImage(text: string): Bytes {
  const t = text.trim();
  if (t === '') throw new ToolError(tm('tools.code.images.pasteBaseData', 'Paste Base64 or a data: URL.'));
  const m = /^data:([^;,]*)(;[^,]*)?,(.*)$/s.exec(t);
  if (m && !/;base64/i.test(m[2] ?? '')) throw new ToolError(tm('tools.code.images.dataUrlBase', 'This data: URL is not Base64-encoded; only Base64 data URLs are supported.'));
  const body = (m ? m[3]! : t).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*=*$/.test(body) || body.replace(/=+$/, '').length % 4 === 1) throw new ToolError(tm('tools.code.images.validBase', 'This is not valid Base64.'));
  const binary = atob(body.replace(/=+$/, '') + '='.repeat((4 - (body.replace(/=+$/, '').length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const type = detectImage(bytes)?.type ?? (m?.[1] || 'application/octet-stream');
  return { bytes, type, name: `image.${EXT[type] ?? 'bin'}` };
}
