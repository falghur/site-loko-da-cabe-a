import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { networkInterfaces } from "node:os";
import http from "node:http";
import { connect, domains, required, settings, verifyTarget } from "./config.mjs";

assert.equal(process.env.PLATFORM_DB_CLUSTER, "development");
const core = settings(domains[0]), school = settings(domains[2]);
const identity = connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD"));
const martial = connect(school.database, school.migrator, required("PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD"));
const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const adminOrigin = "http://admin.localhost:5173", portalOrigin = "http://localhost:4322";
const id = randomUUID(), userEmail = `goal16d.${id}@example.test`, name = `SYNTHETIC GOAL16D ${id}`;
const announcementTitle = `SYNTHETIC GOAL16D AVISO ${id}`;
const username = `goal16d.${id.slice(0, 8)}`;
const proxies = [], browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
let page, organizationId, invitationId, userId, announcementId, loggedOut = false;

function proxy(port, upstream) {
  const server = http.createServer((req, res) => {
    const request = http.request({ hostname: upstream, port: upstream === "admin" ? 5173 : 4322,
      path: req.url, method: req.method, headers: req.headers }, response => {
      const headers = { ...response.headers };
      delete headers.connection; delete headers["transfer-encoding"];
      res.writeHead(response.statusCode ?? 502, headers); response.pipe(res);
    });
    request.on("error", () => { res.writeHead(502); res.end(); }); req.pipe(request);
  });
  proxies.push(server); return new Promise(resolve => server.listen(port, "0.0.0.0", resolve));
}

async function api(page, path, method = "GET", body) {
  return page.evaluate(async input => {
    const identity = await (await fetch("/auth/me", { cache: "no-store" })).json();
    const headers = { "X-CSRF-Token": identity.csrf };
    const init = { method: input.method, headers, credentials: "same-origin", cache: "no-store" };
    if (input.method !== "GET") { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(input.body); }
    const response = await fetch(input.path, init);
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { path, method, body });
}

await identity.connect(); await martial.connect();
await verifyTarget(identity, core.database); await verifyTarget(martial, school.database);
try {
  const memberships = await identity.query(`SELECT m.organization_id,m.role_key FROM platform.memberships m
    JOIN platform.users u ON u.id=m.user_id JOIN platform.organizations o ON o.id=m.organization_id
    WHERE lower(u.email)=lower($1) AND o.name='Martial Arts Smoke' AND m.is_active`, [required("SMOKE_EMAIL")]);
  assert.equal(memberships.rowCount, 1); assert.equal(memberships.rows[0].role_key, "martial_arts_owner");
  organizationId = memberships.rows[0].organization_id;
  const addresses = Object.values(networkInterfaces()).flat().filter(value => value?.family === "IPv4" && !value.internal)
    .flatMap(value => [value.address, `::ffff:${value.address}`]);
  const keys = [`email:${required("SMOKE_EMAIL").toLowerCase()}`, ...addresses.map(value => `address:${value}`)]
    .map(value => createHmac("sha256", Buffer.from(required("AUTH_SECRET"), "base64url")).update(value).digest("hex"));
  const limits = await identity.query(`SELECT attempts FROM platform.login_limits
    WHERE key_hash=ANY($1::text[]) AND opened_at>now()-interval '15 minutes'`, [keys]);
  assert.ok(limits.rows.every(row => row.attempts < 9), "Normal authentication rate-limit window must expire before login");
  await martial.query(`INSERT INTO platform.students(organization_id,id,full_name,date_of_birth,status)
    VALUES($1,$2,$3,'1999-01-01','active')`, [organizationId, id, name]);
  await proxy(5173, "admin"); await proxy(4322, "martial-arts-web");
  const context = await browser.newContext(); page = await context.newPage();
  await page.goto(`${adminOrigin}/login`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("E-mail").fill(required("SMOKE_EMAIL"));
  await page.getByLabel("Senha", { exact: true }).fill(required("SMOKE_PASSWORD"));
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL(url => url.pathname !== "/login");
  await page.getByRole("button", { name: "Trocar organização" }).click();
  await page.getByRole("menuitem", { name: "Martial Arts Smoke", exact: true }).click();
  const created = await api(page, `/admin/martial-arts/${organizationId}/portal-access/invitations`, "POST", { invitations: [{
    recipientName: name, recipientEmail: userEmail, recipientUsername: username, identityVerified: true,
    accesses: [{ kind: "student", studentId: id, guardianId: null, personalAccess: true, academicAccess: true,
      financialAccess: false, contractAccess: false, childAccountAuthorized: false, relationshipVerified: false }],
  }] });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  invitationId = created.body.items[0].id;
  const activationUrl = created.body.items[0].invitationUrl;
  assert.ok(activationUrl.includes("/portal/ativar/#"));
  const announcement = await api(page, `/admin/martial-arts/${organizationId}/portal-access/announcements`, "POST", {
    title: announcementTitle, message: "Aviso sintético local para validação.", startsAt: new Date(Date.now() - 60_000).toISOString(),
    expiresAt: null, audience: { studentIds: [id], disciplineId: null, classId: null, graduationId: null, ageGroup: "all", includeGuardians: false }, revision: 0,
  });
  assert.equal(announcement.status, 201, JSON.stringify(announcement.body)); announcementId = announcement.body.id;
  await page.goto(activationUrl);
  await page.getByRole("heading", { name: "Ativar acesso" }).waitFor();
  const password = `Goal16D-${id.slice(0, 8)}-Access!`;
  await page.getByLabel(/Crie uma senha/).fill(password);
  await page.getByLabel("Repita a senha").fill(password);
  await page.getByRole("button", { name: "Ativar acesso" }).click();
  await page.waitForURL(`${portalOrigin}/portal/`);
  await page.locator(".portal-app").waitFor();
  const auth = await page.evaluate(async () => (await fetch("/api/portal/auth/me", { cache: "no-store" })).json());
  assert.equal(auth.user.email, userEmail);
  const dependents = await page.evaluate(async () => (await fetch("/api/portal/dependents", { cache: "no-store" })).json());
  assert.equal(dependents.dependents.length, 1);
  assert.equal(dependents.dependents[0].id, id);
  assert.equal(dependents.dependents[0].financialAccess, false);
  const academic = await page.evaluate(async studentId => {
    const response = await fetch(`/api/portal/dependents/${studentId}/academic`, { cache: "no-store" });
    return { status: response.status, body: await response.json() };
  }, id);
  assert.equal(academic.status, 200);
  assert.equal(academic.body.student.id, id);
  const financial = await page.evaluate(async () => {
    const response = await fetch("/api/portal/financial", { cache: "no-store" });
    return { status: response.status, body: await response.json().catch(() => null) };
  });
  assert.equal(financial.status, 403, "A student invite without a financial grant must be denied finance");
  await page.goto(`${adminOrigin}/`, { waitUntil: "domcontentloaded" });
  const published = await api(page, `/admin/martial-arts/${organizationId}/portal-access/announcements/${announcementId}/publish`, "POST", { revision: 1 });
  assert.equal(published.status, 201, JSON.stringify(published.body));
  assert.equal(published.body.recipientAccounts, 1);
  await page.goto(`${portalOrigin}/portal/notifications/`, { waitUntil: "domcontentloaded" });
  await page.locator(".portal-app").waitFor();
  const notifications = await page.evaluate(async () => (await fetch("/api/portal/notifications", { cache: "no-store" })).json());
  const target = notifications.items.find(item => item.title === announcementTitle);
  assert.ok(target, "Published targeted announcement must be visible in the authorized portal inbox");
  assert.equal(target.message, "Aviso sintético local para validação.");
  const marked = await page.evaluate(async notificationId => {
    const auth = await (await fetch("/api/portal/auth/me", { cache: "no-store" })).json();
    return (await fetch(`/api/portal/notifications/read/${notificationId}`, { method: "POST", headers: { "X-CSRF-Token": auth.csrf } })).status;
  }, target.id);
  assert.equal(marked, 201);
  const persistedRead = await martial.query("SELECT read_at IS NOT NULL AS read FROM platform.portal_notifications WHERE organization_id=$1 AND id=$2 AND announcement_id=$3", [organizationId, target.id, announcementId]);
  assert.equal(persistedRead.rows[0]?.read, true);
  const logout = await page.evaluate(async () => {
    const me = await (await fetch("/api/portal/auth/me", { cache: "no-store" })).json();
    return (await fetch("/api/portal/auth/logout", { method: "POST", headers: { "X-CSRF-Token": me.csrf } })).status;
  });
  assert.equal(logout, 204); loggedOut = true;
  const sessions = await identity.query(`SELECT count(*)::int AS n FROM platform.sessions
    WHERE user_id=(SELECT id FROM platform.users WHERE email=$1) AND audience='martial_portal' AND revoked_at IS NULL`, [userEmail]);
  assert.equal(sessions.rows[0].n, 0);
  console.log("PASS local Admin→Portal: invite 201, normal activation, scoped academic 200/finance 403, targeted announcement publication→portal inbox→read, normal logout 204.");
} finally {
  if (page && !loggedOut) {
    await page.evaluate(async () => {
      const me = await fetch("/api/portal/auth/me", { cache: "no-store" }).then(response => response.ok ? response.json() : null);
      if (me) await fetch("/api/portal/auth/logout", { method: "POST", headers: { "X-CSRF-Token": me.csrf } });
    }).catch(() => {});
  }
  if (page) {
    await page.goto(`${adminOrigin}/`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.evaluate(async () => {
      const me = await fetch("/auth/me", { cache: "no-store" }).then(response => response.ok ? response.json() : null);
      if (me) await fetch("/auth/logout", { method: "POST", headers: { "X-CSRF-Token": me.csrf } });
    }).catch(() => {});
  }
  await browser.close();
  for (const server of proxies) await new Promise(resolve => server.close(resolve));
  if (invitationId) {
    const invite = await identity.query("SELECT target_user_id FROM platform.portal_invitations WHERE organization_id=$1 AND id=$2", [organizationId, invitationId]);
    userId = invite.rows[0]?.target_user_id ?? (await identity.query("SELECT id FROM platform.users WHERE email=$1", [userEmail])).rows[0]?.id;
    await martial.query("DELETE FROM platform.portal_notifications WHERE organization_id=$1 AND student_id=$2", [organizationId, id]);
    await identity.query(`DELETE FROM platform.portal_access_events WHERE organization_id=$1 AND
      (invitation_id=$2 OR user_id=$3 OR access_id IN (SELECT id FROM platform.portal_access WHERE organization_id=$1 AND user_id=$3))`,
    [organizationId, invitationId, userId ?? null]);
    await identity.query("DELETE FROM platform.portal_access WHERE organization_id=$1 AND student_id=$2 AND user_id=$3", [organizationId, id, userId]);
    await identity.query("DELETE FROM platform.portal_invitation_access WHERE organization_id=$1 AND invitation_id=$2", [organizationId, invitationId]);
    await identity.query("DELETE FROM platform.portal_invitations WHERE organization_id=$1 AND id=$2", [organizationId, invitationId]);
  }
  if (announcementId) {
    await martial.query("DELETE FROM platform.portal_notifications WHERE organization_id=$1 AND announcement_id=$2", [organizationId, announcementId]);
    await martial.query("DELETE FROM platform.portal_announcements WHERE organization_id=$1 AND id=$2 AND title=$3", [organizationId, announcementId, announcementTitle]);
  }
  if (userId) {
    await identity.query("DELETE FROM platform.sessions WHERE user_id=$1 AND audience='martial_portal'", [userId]);
    await identity.query("DELETE FROM platform.portal_accounts WHERE organization_id=$1 AND user_id=$2", [organizationId, userId]);
    await identity.query("DELETE FROM platform.portal_access_events WHERE organization_id=$1 AND user_id=$2", [organizationId, userId]);
    await identity.query("DELETE FROM platform.users WHERE id=$1 AND email=$2", [userId, userEmail]);
  }
  if (organizationId) await martial.query("DELETE FROM platform.students WHERE organization_id=$1 AND id=$2 AND full_name=$3", [organizationId, id, name]);
  if (organizationId) {
    assert.equal((await martial.query("SELECT count(*)::int AS n FROM platform.students WHERE organization_id=$1 AND id=$2", [organizationId, id])).rows[0].n, 0);
    assert.equal((await identity.query("SELECT count(*)::int AS n FROM platform.portal_invitations WHERE organization_id=$1 AND id=$2", [organizationId, invitationId ?? id])).rows[0].n, 0);
    assert.equal((await identity.query("SELECT count(*)::int AS n FROM platform.portal_access WHERE organization_id=$1 AND student_id=$2", [organizationId, id])).rows[0].n, 0);
    assert.equal((await identity.query("SELECT count(*)::int AS n FROM platform.users WHERE email=$1 OR username=$2", [userEmail, username])).rows[0].n, 0);
    assert.equal((await martial.query("SELECT count(*)::int AS n FROM platform.portal_announcements WHERE organization_id=$1 AND title=$2", [organizationId, announcementTitle])).rows[0].n, 0);
    assert.equal((await martial.query("SELECT count(*)::int AS n FROM platform.portal_notifications WHERE organization_id=$1 AND title=$2", [organizationId, announcementTitle])).rows[0].n, 0);
  }
  await martial.end(); await identity.end();
  console.log("Exact synthetic student, invitation, portal account/access, and sessions cleanup verified.");
}
