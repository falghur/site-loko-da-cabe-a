import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  session: false,
  vite: {
    plugins: [tailwindcss()],
    server: {
      allowedHosts: ["automotive-web"],
      proxy: { "/public": { target: process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000", changeOrigin: true } },
    },
  },
  security: { allowedDomains: [{ hostname: "automotive.localhost" }] },
});
