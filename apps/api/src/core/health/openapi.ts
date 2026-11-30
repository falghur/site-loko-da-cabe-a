import { schoolManagementOpenApi } from "../../modules/martial-arts/management-openapi.js";
import { authOpenApi } from "../auth/openapi.js";
import { inventoryOpenApi } from "../../modules/automotive/inventory/openapi.js";
import { familyDiscountOpenApi } from "../../modules/martial-arts/finance/openapi.js";
import { storeOpenApi } from "../../modules/martial-arts/store/openapi.js";

const databaseStatus = { type: "string", enum: ["up", "down"] };
const databases = {
  type: "object",
  required: ["core", "automotive", "martialArts"],
  properties: { core: databaseStatus, automotive: databaseStatus, martialArts: databaseStatus },
};

function readinessResponse(description: string, status: "ok" | "unavailable") {
  return {
    description,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["status", "databases"],
          properties: { status: { type: "string", const: status }, databases },
        },
      },
    },
  };
}

export const healthOpenApi = {
  openapi: "3.1.0",
  info: { title: "API da plataforma", version: "0.1.0" },
  components: { securitySchemes: authOpenApi.securitySchemes },
  paths: {
    ...authOpenApi.paths,
    ...inventoryOpenApi,
    ...familyDiscountOpenApi,
    ...storeOpenApi,
    ...schoolManagementOpenApi,
    "/health": {
      get: {
        responses: {
          "200": {
            description: "Processo ativo",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["status"],
                  properties: { status: { type: "string", const: "ok" } },
                },
              },
            },
          },
        },
      },
    },
    "/health/ready": {
      get: {
        responses: {
          "200": readinessResponse("Conexões disponíveis", "ok"),
          "503": readinessResponse("Uma ou mais conexões indisponíveis", "unavailable"),
        },
      },
    },
  },
};
