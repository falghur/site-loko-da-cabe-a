import { constants, type ReadStream } from "node:fs";
import { link, open, lstat, realpath, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { isAbsolute, join, resolve } from "node:path";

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
    if (!/^[a-f0-9]{32}-(main|medium|thumb)\.webp$/.test(key)) {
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

  read(key: string): Promise<ReadStream> {
    return this.openRead(this.path(key));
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
}
