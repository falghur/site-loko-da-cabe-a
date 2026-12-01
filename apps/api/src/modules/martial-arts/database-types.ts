import type { createPlatformDatabases } from "@platform/database";

type MartialDb = ReturnType<typeof createPlatformDatabases>["martialArts"]["db"];

export type MartialTransaction = Parameters<Parameters<MartialDb["transaction"]>[0]>[0];
