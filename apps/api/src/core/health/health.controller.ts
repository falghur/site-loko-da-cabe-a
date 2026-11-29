import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import { sql } from "@platform/database";
import { DatabaseService } from "../database/database.service.js";
import { healthOpenApi } from "./openapi.js";

@Controller()
export class HealthController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get("health")
  health(): { status: "ok" } {
    return { status: "ok" };
  }

  @Get("openapi.json")
  openApi() {
    return healthOpenApi;
  }

  @Get("health/ready")
  async ready() {
    const checks = Object.entries(this.database.connections).map(async ([name, connection]) => {
      try {
        await connection.db.execute(sql`SELECT 1`);
        return [name, "up"] as const;
      } catch {
        return [name, "down"] as const;
      }
    });
    const results = await Promise.all(checks);
    const databases = Object.fromEntries(results);
    if (results.some(([, state]) => state === "down")) {
      throw new ServiceUnavailableException({ status: "unavailable", databases });
    }
    return { status: "ok", databases };
  }
}
