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
  [new RegExp(`^/admin/automotive/${id}/records/(profile|showroom|guide|delivery|expense|trade|review|offer|sale|deal|task|settings|collection)$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/automotive/${id}/(team|operations|(offer|costs|profile)/${id})$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles$`), ["GET", "POST"]],
  [new RegExp(`^/admin/automotive/${id}/settings$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/automotive/${id}/settings/branding$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/settings/branding/(logo|hero|institutional)/(main|medium|thumb)$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/settings/branding/(logo|hero|institutional)$`), ["POST", "DELETE"]],
  [new RegExp(`^/admin/automotive/${id}/radar/whatsapp$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/radar/whatsapp/(settings|approve)$`), ["PUT"]],
  [new RegExp(`^/admin/automotive/${id}/radar$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/radar/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/automotive/${id}/(?:leads|notifications|dashboard)$`), ["GET"]],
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

const commercialRoutes: [RegExp, readonly string[]][] = [
  [new RegExp(`^/admin/automotive/${id}/arrivals$`), ["GET", "POST"]],
  [new RegExp(`^/admin/automotive/${id}/arrivals/${id}$`), ["PATCH"]],
  [new RegExp(`^/admin/automotive/${id}/arrivals/${id}/(convert|archive)$`), ["POST"]],
  [new RegExp(`^/admin/automotive/${id}/arrivals/${id}/photos$`), ["GET", "POST"]],
  [new RegExp(`^/admin/automotive/${id}/arrivals/${id}/photos/order$`), ["PUT"]],
  [new RegExp(`^/admin/automotive/${id}/arrivals/${id}/photos/${id}$`), ["PATCH", "DELETE"]],
  [new RegExp(`^/admin/automotive/${id}/visits$`), ["GET", "POST"]],
  [new RegExp(`^/admin/automotive/${id}/visits/settings$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/automotive/${id}/visits/${id}$`), ["PATCH"]],
  [new RegExp(`^/admin/automotive/${id}/testimonials$`), ["GET", "POST"]],
  [new RegExp(`^/admin/automotive/${id}/testimonials/order$`), ["PUT"]],
  [new RegExp(`^/admin/automotive/${id}/testimonials/${id}$`), ["PATCH", "DELETE"]],
  [new RegExp(`^/admin/(automotive|martial-arts)/${id}/cross-promotion$`), ["GET", "PUT"]],
];

const videoRoutes: [RegExp, readonly string[]][] = [
  [new RegExp(`^/admin/(automotive|martial-arts)/${id}/videos$`), ["GET"]],
  [new RegExp(`^/admin/(automotive|martial-arts)/${id}/videos/(external|upload)$`), ["POST"]],
  [new RegExp(`^/admin/(automotive|martial-arts)/${id}/videos/${id}$`), ["PATCH", "DELETE"]],
  [new RegExp(`^/admin/(automotive|martial-arts)/${id}/videos/${id}/(replace|publication|retry|poster)$`), ["POST"]],
  [new RegExp(`^/admin/(automotive|martial-arts)/${id}/videos/${id}/(poster|playback)$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/videos$`), ["GET"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/videos/order$`), ["PUT"]],
  [new RegExp(`^/admin/automotive/${id}/vehicles/${id}/videos/${id}$`), ["POST", "DELETE"]],
];

const schoolRoutes: [RegExp, readonly string[]][] = [
  [new RegExp(`^/admin/martial-arts/${id}/curricula(/assessment)?$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/curricula/assessment/(teaching|attention|preparation|(study|history)/${id})$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/curricula/assessment/clearance$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials/${id}/discussion$`), ["GET","POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/(options|search)$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/categories$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/settings$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/students/${id}/(tuition-preview|exemptions)$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/students$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/students/${id}/exemptions$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/exemptions/${id}/revoke$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials/${id}/(publish|unpublish|archive)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials/${id}/preview$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials/${id}/preview-students$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials/${id}/assets/(image|pdf|video)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials/${id}/assets/${id}/remove$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/materials/${id}/assets/${id}/(content|thumbnail)$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-library/(preview-audience|reorder)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-routines$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-routines/options$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-routines/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-routines/${id}/(publish|unpublish|archive|duplicate)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-routines/${id}/preview-students$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/training-routines/(preview|reorder)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/contract-requests$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/contract-requests/${id}/(approve|reject)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/recipients$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/invitations$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/invitations/${id}/(regenerate|revoke)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/recovery$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/accounts/${id}/status$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/accounts/${id}/sessions/revoke$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/access/${id}/revoke$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/announcements$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/push-settings$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/announcements/audience-options$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/announcements/preview$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/announcements/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/announcements/${id}/(publish|archive|contact)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/portal-access/announcement-settings$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/registrations/campaigns$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/registrations/campaigns/${id}/(link|close|revoke)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/registrations/requests$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/registrations/requests/approve-batch$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/registrations/retention/anonymize$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/registrations/requests/${id}$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/registrations/requests/${id}/(approve|reject)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/import/options$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/import/(preview|confirm)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/import/history$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/bulk/(preview|execute)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/export(?:/preview)?$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/(categories|products|sales|disciplines)$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/(categories|products)/${id}(?:/visibility)?$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/products/${id}/sellables$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/products/${id}/sellables/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/products/${id}/costs$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/products/${id}/photos$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/products/${id}/photos/${id}$`), ["PATCH"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/photos/${id}/(main|medium|thumb)$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/settings$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/(inventory|orders)(?:/summary)?$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/inventory/${id}/movements$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/inventory/${id}/adjustments$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/orders/${id}$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/orders/${id}/(reservation|complete|pickup)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/sales/(summary|margin|best-sellers|${id})$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/store/sales/${id}/reversal$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/classes/${id}/students$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/classes/${id}/students/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/classes/${id}/attendance/history$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/classes/${id}/schedule-options$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/enrollments/agreements/options$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/enrollments/agreements$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/dashboard(?:/(?:finance|notifications))?$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/media$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/media/${id}$`), ["PATCH"]],
  [new RegExp(`^/admin/martial-arts/${id}/media/${id}/(main|medium|thumb)$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/(settings|editorial)$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/family-groups$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/family-groups/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/family-groups/${id}/preview$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/instructor-users$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/(disciplines|instructors|students|guardians|classes|enrollments|levels|exams|inquiries|plans|charges)$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/(disciplines|instructors|students|guardians|classes|enrollments|levels|exams|inquiries|plans|charges)/${id}$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/student-plans$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/sessions/closure$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/sessions$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/(achievements/challenges|portal-access/feedback)$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/birthdays$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/achievements/definitions$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/achievements/definitions/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/achievements/students/${id}$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/achievements/awards$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/achievements/awards/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/events(/options)?$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/events$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/events/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/events/${id}/registrations$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/events/registrations/${id}/(decision|attendance)$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/events/${id}/attendance/batch$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/attendance-policy$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/receipts$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/(templates|events)$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/templates$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/templates/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/events/${id}/eligible$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/issue$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/${id}/progression$`), ["GET","PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/${id}/revoke$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/certificates/${id}/pdf$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/academic-assessments/options$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/academic-assessments$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/academic-assessments/templates$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/academic-assessments/students/${id}$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/academic-assessments/(templates/${id}|${id}(/visibility)?)$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/(levels/${id}/requirements|students/${id}/journey)$`), ["GET","POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/progressions$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/(progressions|charges/generate)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/sessions/${id}$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/sessions/${id}/attendance$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/${id}/(guardians|attendance|progression|emergency-contact|portrait|observations)$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/students/${id}/approved-exams$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/exams/${id}/promotions$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/exams/${id}/participants$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/assessment-template$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/assessment-collection$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/assessments/erase-expired$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/inquiries/${id}/assessments$`), ["GET", "POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/inquiries/${id}/assessments/manual$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/inquiries/${id}/assessments/${id}$`), ["GET", "PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/inquiries/${id}/assessments/${id}/revoke$`), ["PUT"]],
  [new RegExp(`^/admin/martial-arts/${id}/(students|inquiries)/${id}/assessment-precautions$`), ["GET"]],
  [new RegExp(`^/admin/martial-arts/${id}/inquiries/${id}/(convert|manual-contact|workflow)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/(payment-batches|expenses)$`), ["POST"]],
  [new RegExp(`^/admin/martial-arts/${id}/cash-summary$`), ["GET"]],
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
            [...inventoryRoutes, ...commercialRoutes, ...videoRoutes, ...schoolRoutes].some(([pattern, methods]) => pattern.test(path.split("?")[0]) && methods.includes(method));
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
