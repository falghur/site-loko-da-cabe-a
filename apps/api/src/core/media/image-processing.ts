import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import sharp from "sharp";

export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 40_000_000;
const variants = [
  { name: "main", size: 1920, quality: 85 },
  { name: "medium", size: 960, quality: 82 },
  { name: "thumb", size: 320, quality: 78 },
] as const;

export type ImageVariant = {
  name: typeof variants[number]["name"];
  data: Buffer;
  width: number;
  height: number;
};

/** Decode and re-encode the image to discard untrusted metadata and original bytes. */
@Injectable()
export class ImageProcessing {
  private active = 0;
  private readonly maxConcurrent = 2;

  async process(input: Buffer): Promise<ImageVariant[]> {
    if (!input.length || input.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException("A imagem deve ter no máximo 12 MiB.");
    }
    if (this.active >= this.maxConcurrent) {
      throw new ServiceUnavailableException("Processamento de imagens ocupado. Tente novamente.");
    }
    this.active++;
    try {
      const source = sharp(input, {
        failOn: "warning", limitInputPixels: MAX_IMAGE_PIXELS, animated: true,
      });
      const metadata = await source.metadata();
      if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format) ||
          !metadata.width || !metadata.height || (metadata.pages ?? 1) !== 1) {
        throw new BadRequestException("Envie uma imagem JPEG, PNG ou WebP sem animação.");
      }
      const output: ImageVariant[] = [];
      for (const variant of variants) {
        const result = await sharp(input, { failOn: "warning", limitInputPixels: MAX_IMAGE_PIXELS })
          .rotate()
          .toColourspace("srgb")
          .resize({ width: variant.size, height: variant.size, fit: "inside", withoutEnlargement: true })
          .webp({ quality: variant.quality })
          .toBuffer({ resolveWithObject: true });
        output.push({ name: variant.name, data: result.data, width: result.info.width, height: result.info.height });
      }
      return output;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException("Imagem inválida, corrompida ou acima do limite de dimensões.");
    } finally {
      this.active--;
    }
  }
}
