import { defineTool } from '../core/types';

/** The implementations, loaded on first use so the catalogue stays small (docs/SPEC.md §5.5). */
const impl = () => import('./impl/images');

const EXAMPLE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAHElEQVR4nGPgz475H395z38QEJOS/8+AzAFJAgBbdxQZagVWyQAAAABJRU5ErkJggg==';

export const imageInfo = defineTool({
  id: 'images.info',
  slug: 'image-info',
  category: 'images',
  title: 'Image info',
  summary: 'See an image’s real format, dimensions, aspect ratio and details such as bit depth, animation and EXIF orientation.',
  about:
    'Reads the file header only, so it is instant even for large images and nothing is decoded. The format comes from the content, not the file name, and a mismatch with what the file claims is shown. Supports PNG (including animated APNG), JPEG (baseline or progressive, EXIF orientation), GIF (frame count), WebP, BMP, ICO, AVIF, HEIC, TIFF (format only) and SVG (size from width, height or viewBox; scripts flagged). Files up to 50 MB; for batches and conversion, use Unsent.',
  keywords: ['image size', 'image dimensions', 'photo resolution', 'file type', 'exif orientation'],
  input: 'bytes',
  output: 'summary',
  inputLabel: 'An image',
  example: EXAMPLE,
  params: [],
  run: async (bytes) => (await impl()).imageInfo(bytes),
});

export const imageToBase64 = defineTool({
  id: 'images.to-base64',
  slug: 'image-to-base64',
  category: 'images',
  title: 'Image to Base64',
  summary: 'Turn an image into a Base64 data URL, ready for CSS, HTML or JSON.',
  about:
    'The media type in the data URL comes from the image’s content, not its file name. Base64 makes files about a third larger, so data URLs suit small images such as icons; larger images are better served as files.',
  keywords: ['data uri', 'data url', 'base64 image', 'inline image', 'css background base64'],
  input: 'bytes',
  output: 'text',
  inputLabel: 'An image',
  example: EXAMPLE,
  params: [
    {
      key: 'format',
      type: 'select',
      label: 'Output',
      default: 'url',
      options: [
        { value: 'url', label: 'Data URL (data:image/…;base64,…)' },
        { value: 'base64', label: 'Base64 only' },
        { value: 'css', label: 'CSS background-image' },
        { value: 'html', label: 'HTML <img> tag' },
      ],
    },
  ],
  run: async (bytes, params) => (await impl()).imageToBase64(bytes, String(params.format)),
});

export const base64ToImage = defineTool({
  id: 'images.from-base64',
  slug: 'base64-to-image',
  category: 'images',
  title: 'Base64 to image',
  summary: 'Turn a Base64 string or data URL back into an image you can see and download.',
  about:
    'Accepts a data: URL or plain Base64 (standard or URL-safe, with or without line breaks). The image type is detected from the decoded content. Raster images are previewed; SVG is offered for download only, so no script in it can run here.',
  keywords: ['base64 decoder image', 'data uri to image', 'decode base64 image'],
  input: 'text',
  output: 'bytes',
  inputLabel: 'Base64 or data URL',
  example: EXAMPLE,
  params: [],
  run: async (text) => (await impl()).base64ToImage(text),
});

/** This category's tools, in catalogue order. */
export default [imageInfo, imageToBase64, base64ToImage];
