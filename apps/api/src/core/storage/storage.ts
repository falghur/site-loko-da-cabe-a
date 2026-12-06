import { constants, createWriteStream, type ReadStream } from "node:fs";
import { link, open, lstat, realpath, unlink, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { isAbsolute, join, resolve } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export interface Storage {
  write(key: string, data: Uint8Array): Promise<void>;
  read(key: string): Promise<ReadStream>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  size(key: string): Promise<number>;
}

/** Local media objects use server-generated UUID keys and never client filenames. */
export class LocalStorage implements Storage {
  private readonly root: string;

  constructor(root: string) {
    if (!isAbsolute(root) || resolve(root) === "/") throw new Error("Configure um diretório absoluto para a mídia.");
    this.root = resolve(root);
  }

  async verifyRoot(): Promise<void> {
    if (await realpath(this.root) !== this.root || !(await lstat(this.root)).isDirectory()) {
      throw new Error("A raiz de mídia deve ser um diretório sem links simbólicos.");
    }
  }

  private path(key: string): string {
    if (!/^[a-f0-9]{32}-(main|medium|thumb|poster)\.webp$/.test(key) &&
        !/^[a-f0-9]{32}-(source|optimized)\.mp4$/.test(key) &&
        !/^[a-f0-9]{32}-certificate\.pdf$/.test(key) &&
        !/^[a-f0-9]{32}-training(?:-(main|thumb))?\.(?:webp|pdf)$/.test(key)) {
      throw new Error("Chave de mídia inválida.");
    }
    return join(this.root, key);
  }

  async write(key: string, data: Uint8Array): Promise<void> {
    const destination = this.path(key);
    await this.verifyRoot();
    const temporary = join(this.root, `.stage-${randomUUID()}`);
    let handle;
    try {
      handle = await open(temporary, "wx", 0o600);
      await handle.writeFile(data);
      await handle.sync();
      await handle.close();
      handle = undefined;
      await link(temporary, destination);
      await unlink(temporary);
    } catch (error) {
      await handle?.close();
      await unlink(temporary).catch((failure: NodeJS.ErrnoException) => {
        if (failure.code !== "ENOENT") throw failure;
      });
      throw error;
    }
  }

  /** Stream large, untrusted uploads to an exclusive staging file with a hard byte limit. */
  async writeStream(key: string, input: Readable, maxBytes: number): Promise<number> {
    const destination = this.path(key);
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error("Limite de upload inválido.");
    await this.verifyRoot();
    const temporary = join(this.root, `.stage-${randomUUID()}`);
    let size = 0;
    try {
      await pipeline(input, new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          size += chunk.length;
          if (size > maxBytes) callback(Object.assign(new Error("FILE_TOO_LARGE"), { code: "FILE_TOO_LARGE" }));
          else callback(null, chunk);
        },
      }), createWriteStream(temporary, { flags: "wx", mode: 0o600 }));
      await link(temporary, destination);
      await unlink(temporary);
      return size;
    } catch (error) {
      await unlink(temporary).catch((failure: NodeJS.ErrnoException) => {
        if (failure.code !== "ENOENT") throw failure;
      });
      throw error;
    }
  }

  read(key: string): Promise<ReadStream> {
    return this.openRead(this.path(key));
  }

  async readRange(key: string, start: number, end: number): Promise<ReadStream> {
    const path = this.path(key);
    await this.verifyRoot();
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await handle.stat();
      if (!info.isFile() || start < 0 || end < start || end >= info.size) throw new Error("Intervalo de mídia inválido.");
      return handle.createReadStream({ start, end });
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  private async openRead(path: string): Promise<ReadStream> {
    await this.verifyRoot();
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!(await handle.stat()).isFile()) throw new Error("Objeto de mídia inválido.");
      return handle.createReadStream();
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const path = this.path(key);
    await this.verifyRoot();
    await unlink(path);
  }

  async exists(key: string): Promise<boolean> {
    try {
      const path = this.path(key);
      await this.verifyRoot();
      return (await lstat(path)).isFile();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  }

  async size(key: string): Promise<number> {
    const path = this.path(key);
    await this.verifyRoot();
    const info = await lstat(path);
    if (!info.isFile()) throw new Error("Objeto de mídia inválido.");
    return info.size;
  }

  async listKeys(): Promise<string[]> {
    await this.verifyRoot();
    const names = await readdir(this.root);
    return names.filter((name) => /^[a-f0-9]{32}-(?:(?:main|medium|thumb|poster)\.webp|(?:source|optimized)\.mp4|certificate\.pdf|training(?:-(?:main|thumb))?\.(?:webp|pdf))$/.test(name));
  }
}
