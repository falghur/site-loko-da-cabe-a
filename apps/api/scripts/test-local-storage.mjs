import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, mkdir, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { LocalStorage } from "../src/core/storage/storage.ts";

test("armazena e recupera objetos com chaves opacas, sem sobrescrever", async () => {
  const root = await mkdtemp(join(tmpdir(), "platform-media-test-"));
  try {
    const store = new LocalStorage(root);
    const key = randomBytes(16).toString("hex") + "-main.webp";
    const bytes = randomBytes(128);
    await store.write(key, bytes);
    assert.equal(await store.exists(key), true);
    assert.equal(await store.size(key), bytes.length);
    const hash = createHash("sha256");
    for await (const chunk of await store.read(key)) hash.update(chunk);
    assert.equal(hash.digest("hex"), createHash("sha256").update(bytes).digest("hex"));
    await assert.rejects(store.write(key, randomBytes(12)), { code: "EEXIST" });
    assert.deepEqual(await readdir(root), [key]);
    await store.delete(key);
    assert.equal(await store.exists(key), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejeita caminhos e chaves arbitrárias", async () => {
  const store = new LocalStorage(join(tmpdir(), "platform-media-unused"));
  for (const key of ["../secret", "/etc/passwd", ".stage-x", "user.webp", "a".repeat(32) + "-main.webp/../x"]) {
    await assert.rejects(store.write(key, Buffer.from("x")), /Chave de mídia inválida/);
    assert.throws(() => store.read(key), /Chave de mídia inválida/);
  }
  assert.throws(() => new LocalStorage("relative"), /diretório absoluto/);
});

test("envia vídeos em streaming com limite e serve intervalos sem carregar o arquivo inteiro", async () => {
  const root = await mkdtemp(join(tmpdir(), "platform-video-test-"));
  try {
    const store = new LocalStorage(root), key = randomBytes(16).toString("hex") + "-optimized.mp4";
    const bytes = Buffer.from("0123456789abcdef");
    assert.equal(await store.writeStream(key, Readable.from([bytes.subarray(0, 4), bytes.subarray(4)]), 32), bytes.length);
    assert.equal(await store.size(key), bytes.length);
    const ranged = [];
    for await (const chunk of await store.readRange(key, 3, 8)) ranged.push(Buffer.from(chunk));
    assert.deepEqual(Buffer.concat(ranged), bytes.subarray(3, 9));
    const tooLarge = randomBytes(16).toString("hex") + "-source.mp4";
    await assert.rejects(store.writeStream(tooLarge, Readable.from([Buffer.alloc(8), Buffer.alloc(8)]), 10), { code: "FILE_TOO_LARGE" });
    assert.equal(await store.exists(tooLarge), false);
    assert.deepEqual((await readdir(root)).sort(), [key]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejeita a raiz redirecionada por link simbólico", async () => {
  const parent = await mkdtemp(join(tmpdir(), "platform-media-test-"));
  try {
    const actual = join(parent, "actual");
    const alias = join(parent, "alias");
    await mkdir(actual);
    await symlink(actual, alias, "dir");
    const store = new LocalStorage(alias);
    const key = randomBytes(16).toString("hex") + "-main.webp";
    await assert.rejects(store.write(key, Buffer.from("teste")), /sem links simbólicos/);
    await assert.rejects(store.read(key), /sem links simbólicos/);
    await assert.rejects(store.delete(key), /sem links simbólicos/);
    assert.deepEqual(await readdir(actual), []);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
