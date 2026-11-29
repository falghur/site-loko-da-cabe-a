import react from "@astrojs/react";
import node from "@astrojs/node";
import { defineConfig } from "astro/config";
import { rm } from "node:fs/promises";

export default defineConfig({
  adapter: node({ mode: "standalone" }),
  output: "server",
  integrations: [react(), {
    name: "local-design-preview",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        await rm(new URL("design-preview/", dir), { recursive: true, force: true });
      },
    },
  }],
  server: { port: 4322 },
});
