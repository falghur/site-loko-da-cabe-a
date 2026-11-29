import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { ImageProcessing, MAX_IMAGE_BYTES } from "../src/core/media/image-processing.ts";

const processor = new ImageProcessing();

for (const format of ["jpeg", "png", "webp"]) {
  test(`processa ${format} sem ampliar ou preservar metadados`, async () => {
    const input = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#728f61" } })
      [format]().withMetadata({ orientation: 6 }).toBuffer();
    const output = await processor.process(input);
    assert.deepEqual(output.map(({ name }) => name), ["main", "medium", "thumb"]);
    for (const variant of output) {
      const metadata = await sharp(variant.data).metadata();
      assert.equal(metadata.format, "webp");
      assert.equal(metadata.exif, undefined);
      assert.equal(metadata.orientation, undefined);
      assert.equal(variant.width, metadata.width);
      assert.equal(variant.height, metadata.height);
      assert.equal(variant.width * 4, variant.height * 3);
    }
    assert.deepEqual(output.map(({ width }) => width), [480, 480, 240]);
  });
}

test("rejeita dados inválidos e arquivos acima do limite", async () => {
  await assert.rejects(processor.process(Buffer.from("conteúdo inválido")));
  await assert.rejects(processor.process(Buffer.alloc(MAX_IMAGE_BYTES + 1)));
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  await assert.rejects(processor.process(svg));
});

test("rejeita imagens acima do limite de pixels", async () => {
  const oversized = await sharp({ create: { width: 8000, height: 5001, channels: 3, background: "#fff" } })
    .png().toBuffer();
  await assert.rejects(processor.process(oversized));
});

test("remove GPS EXIF das três variantes", async () => {
  const input = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#718051" } })
    .jpeg().withExif({
      IFD3: {
        GPSLatitudeRef: "S", GPSLatitude: "23/1 30/1 0/1",
        GPSLongitudeRef: "W", GPSLongitude: "46/1 30/1 0/1",
      },
    }).toBuffer();
  const metadata = await sharp(input).metadata();
  assert.ok(metadata.exif?.includes(Buffer.from([0x25, 0x88, 0x04, 0x00])) ||
    metadata.exif?.includes(Buffer.from([0x88, 0x25, 0x00, 0x04])), "A imagem de origem precisa conter a tag do diretório GPS.");
  const variants = await processor.process(input);
  assert.equal(variants.length, 3);
  for (const { data } of variants) assert.equal((await sharp(data).metadata()).exif, undefined);
});

test("limita o lado mais longo de cada variante e preserva a proporção", async () => {
  const input = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#394d68" } })
    .png().toBuffer();
  const output = await processor.process(input);
  assert.deepEqual(output.map(({ width, height }) => [width, height]), [[1920, 960], [960, 480], [320, 160]]);
});
