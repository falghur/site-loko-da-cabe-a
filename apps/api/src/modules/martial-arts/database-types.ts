import type { createPlatformDatabases } from "@platform/database";

type MartialDb = ReturnType<typeof createPlatformDatabases>["martialArts"]["db"];
type CoreDb = ReturnType<typeof createPlatformDatabases>["core"]["db"];

export type MartialTransaction = Parameters<Parameters<MartialDb["transaction"]>[0]>[0];
export type CoreTransaction = Parameters<Parameters<CoreDb["transaction"]>[0]>[0];
