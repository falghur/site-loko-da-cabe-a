import * as core from "./core/schema.js";
import * as automotive from "./automotive/schema.js";
import * as martialArts from "./martial-arts/schema.js";
import { connect, type DatabaseConfig } from "./shared/connection.js";

export type { DatabaseConfig };
export { core, automotive, martialArts };

export function createPlatformDatabases(config: Record<"core" | "automotive" | "martialArts", DatabaseConfig>) {
  return {
    core: connect(config.core, core),
    automotive: connect(config.automotive, automotive),
    martialArts: connect(config.martialArts, martialArts),
  };
}

export { sql } from "drizzle-orm";
