import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { posterVariantPath, posterWidths } from '../anime-page.mjs';

const concurrency = 4;

export async function generatePosterSet({ sourceRoot, outputRoot, assetPaths }) {
  const measurements = new Map();
  let next = 0;
  async function processPosters() {
    while (next < assetPaths.length) {
      const ref = assetPaths[next++];
      const source = join(sourceRoot, ref);
      const { autoOrient: { width } } = await sharp(source).metadata();
      if (!Number.isInteger(width) || width <= 0) throw new Error(`Cannot read poster width: ${ref}`);
      measurements.set(ref, width);
      const targetWidths = posterWidths.filter(target => target < width);
      if (!targetWidths.length) continue;
      await mkdir(dirname(join(outputRoot, posterVariantPath(ref, targetWidths[0]))), { recursive: true });
      for (const target of targetWidths) {
        await sharp(source).autoOrient().resize({ width: target, withoutEnlargement: true })
          .webp({ quality: 80, effort: 4 })
          .toFile(join(outputRoot, posterVariantPath(ref, target)));
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, assetPaths.length) }, processPosters));
  return measurements;
}
