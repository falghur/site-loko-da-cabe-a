import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const origin = new URL(process.env.ADMIN_AUTH_ORIGIN || "http://admin.localhost:5173");
const bridge = process.env.ADMIN_AUTH_BRIDGE_KEY ?? "";
const authRoutes = new Map([
  ["/auth/managed-users", "GET"], ["/auth/managed-users/change", "POST"],
  ["/auth/challenge", "GET"], ["/auth/me", "GET"], ["/auth/organizations", "GET"],
  ["/auth/login", "POST"], ["/auth/logout", "POST"], ["/auth/organization/select", "POST"],
]);

const id = "[0-9a-fA-F-]{36}";
const inventoryRoutes: [RegExp, readonly string[]][] = [
  [new RegExp(`^/admin/automotive/${id}/vehicles$`), ["GET", "POST"]],
  [new RegExp(`^/admin/automotive/${id}/settings$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/automotive/${id}/leads$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/leads/vehicles$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/leads/${id}$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}$`), ["GET", "PATCH"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/photos$`), ["GET", "POST", "PATCH"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/photos/${id}/(main|medium|thumb)$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/history$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/social-links$`), ["GET", "POST"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/social-links/reorder$`), ["PUT"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/social-links/${id}$`), ["PATCH", "DELETE"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/(publish|hide|archive|status|correct-status)$`), ["POST"]],
  [new RegExp(`^/admin/automotive/${id}/catalog/(brands|models|features)$`), ["GET", "POST"]],
  [new RegExp(`^/admin/automotive/${id}/catalog/categories$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/catalog/starter$`), ["POST"]],
  [new RegExp(`^/admin/automotive/${id}/catalog/(brands|models|features)/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/automotive/${id}/catalog/(brands|models|features)/${id}/deactivate$`), ["POST"]],
];

const schoolRoutes: [RegExp, readonly string[]][] = [
  [new RegExp(`^/admin/martial-arts/${id}/classes/${id}/students$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/classes/${id}/students/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/classes/${id}/attendance/history$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/classes/${id}/schedule-options$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/dashboard(?:/finance)?$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/media$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/media/${id}$`), ["PATCH"]],
  [new RegExp(`^/admin/martial-arts/${id}/media/${id}/(main|medium|thumb)$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/settings$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/family-groups$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/family-groups/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/family-groups/${id}/preview$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/instructor-users$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/(disciplines|instructors|students|guardians|classes|enrollments|levels|exams|inquiries|plans|charges)$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/(disciplines|instructors|students|guardians|classes|enrollments|levels|exams|inquiries|plans|charges)/${id}$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/student-plans$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/sessions$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/(progressions|charges/generate)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/sessions/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/sessions/${id}/attendance$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/${id}/(guardians|attendance|progression)$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/${id}/approved-exams$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/exams/${id}/participants$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/inquiries/${id}/convert$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/charges/${id}/(cancel|payments)$`), ["POST", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/payments/${id}/reverse$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/financial-report$`), ["GET"]],
];
export default defineConfig({
  plugins: [
    react(), tailwindcss(),
    {
      name: "shared-admin-auth-boundary",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const host = request.headers.host;
          const path = request.url ?? "";
          if (path === "/health" && host === "127.0.0.1:5173") {
            response.end("ok");
            return;
          }
          if (host !== origin.host) {
            response.writeHead(403).end();
            return;
          }
          response.setHeader("X-Frame-Options", "DENY");
          response.setHeader("X-Content-Type-Options", "nosniff");
          response.setHeader("Referrer-Policy", "same-origin");
          const isAuth = path.startsWith("/auth/");
          if (!isAuth && !path.startsWith("/admin/automotive/") && !path.startsWith("/admin/martial-arts/")) return next();
          response.setHeader("Cache-Control", "no-store, private");
          const method = request.method ?? "";
          const allowed = isAuth ? authRoutes.get(path.split("?")[0]) === method :
            [...inventoryRoutes, ...schoolRoutes].some(([pattern, methods]) => pattern.test(path.split("?")[0]) && methods.includes(method));
          if (!allowed) {
            response.writeHead(404).end();
            return;
          }
          if ((request.headers.origin && request.headers.origin !== origin.origin) ||
              (method !== "GET" && request.headers.origin !== origin.origin) ||
              (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin")) {
            response.writeHead(403).end();
            return;
          }
          if (!/^[A-Za-z0-9_-]{43}$/.test(bridge)) {
            response.writeHead(503).end();
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    host: "0.0.0.0", port: 5173, strictPort: true, cors: false,
    proxy: {
      "^/(auth/|admin/automotive/|admin/martial-arts/)": {
        target: process.env.ADMIN_AUTH_API_TARGET || "http://api:3000",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (upstream, request) => {
            upstream.setHeader("x-auth-bridge", bridge);
            upstream.setHeader("x-auth-address", request.socket.remoteAddress ?? "unknown");
            const cookies = request.headers.cookie?.split(";").map((item) => item.trim())
              .filter((item) => /^platform_admin_auth_(?:login|session)=/.test(item));
            if (cookies?.length) upstream.setHeader("cookie", cookies.join("; "));
            else upstream.removeHeader("cookie");
          });
        },
      },
    },
  },
});
