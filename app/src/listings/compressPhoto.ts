// NFR-08a (SDD C-01, IF-COM-05): every listing photo is compressed to 500 KB or less before upload, so it goes
// through on a slow connection. First the photo is made smaller, then the JPEG quality is lowered step by step until
// the file fits. The limit comes from @nowaste/shared (PHOTO_MAX_BYTES), the same value the server checks.
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { File } from 'expo-file-system';

/** The native steps, replaceable in tests (the real ones do not run in Jest). */
export interface PhotoTools {
  /** Re-encodes the photo as JPEG at most `width` pixels wide at the given quality; returns the new file. */
  shrink(uri: string, width: number, quality: number): Promise<string>;
  /** The file size in bytes, or null when it cannot be read. */
  sizeOf(uri: string): number | null | Promise<number | null>;
}

/** A local file for expo-file-system; a bare path (no scheme) is turned into a file:// address first. */
function localFile(uri: string): File {
  return new File(uri.includes('://') ? uri : `file://${uri}`);
}

const expoTools: PhotoTools = {
  async shrink(uri, width, quality) {
    const result = await manipulateAsync(uri, [{ resize: { width } }], {
      compress: quality,
      format: SaveFormat.JPEG,
    });
    return result.uri;
  },
  // The size property can be missing on some phones (the report photo was refused as "too large" because of it), so
  // the bytes are counted as a fallback. Still null when the file cannot be read at all.
  async sizeOf(uri) {
    try {
      const size = localFile(uri).size;
      if (typeof size === 'number' && size > 0) return size;
    } catch {
      // fall through to counting the bytes
    }
    try {
      return (await localFile(uri).arrayBuffer()).byteLength;
    } catch {
      return null;
    }
  },
};

// Wide enough to recognise the food, small enough for slow mobile data.
const WIDTHS = [1600, 1280, 1024, 800, 640];
const QUALITIES = [0.8, 0.65, 0.5, 0.35];

/** Returns a JPEG of at most `maxBytes`, or null when the photo cannot be made that small. */
export async function compressPhoto(
  uri: string,
  maxBytes: number,
  tools: PhotoTools = expoTools,
): Promise<string | null> {
  for (const width of WIDTHS) {
    for (const quality of QUALITIES) {
      const out = await tools.shrink(uri, width, quality);
      const size = await tools.sizeOf(out);
      if (size !== null && size <= maxBytes) return out;
    }
  }
  return null;
}
