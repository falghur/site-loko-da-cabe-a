import { Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { createPlatformDatabases } from "@platform/database";
import { databaseConfig } from "../../config/database.js";

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly connections = createPlatformDatabases(databaseConfig());

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(Object.values(this.connections).map((connection) => connection.close()));
  }
}
