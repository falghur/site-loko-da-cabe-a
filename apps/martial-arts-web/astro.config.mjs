import react from "@astrojs/react";
import node from "@astrojs/node";
import { defineConfig } from "astro/config";

export default defineConfig({
  adapter: node({ mode: "standalone" }),
  output: "server",
  integrations: [react()],
  server: { port: 4322 },
  vite: { server: {
    allowedHosts: ["martial-arts-web"],
    proxy: { "/public": { target: process.env.MARTIAL_ARTS_PUBLIC_API_ORIGIN ?? "http://api:3000", changeOrigin: true } },
  } },
});
