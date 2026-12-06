import assert from "node:assert/strict";
import { test } from "node:test";
import { navigationGroups } from "/workspace/apps/admin/src/app/navigation-groups.ts";
import { inventoryLinks } from "/workspace/apps/admin/src/modules/automotive/inventory/navigation.ts";
import { schoolLinks } from "/workspace/apps/admin/src/modules/martial-arts/navigation.ts";

test("Radar and commercial settings appear only with their existing permissions", () => {
  const org = { kind: "automotive", automotiveAccess: true, permissions: ["automotive.vehicles.read"] };
  const groups = current => navigationGroups("/automotive", inventoryLinks(current));
  assert.deepEqual(groups(org).map(group => group.name), ["Estoque"]);
  const reader = { ...org, permissions: [...org.permissions, "automotive.leads.read"] };
  assert.deepEqual(groups(reader).find(group => group.name === "Comercial").entries.map(entry => entry.path),
    ["/automotive/leads", "/automotive/radar"]);
  const manager = { ...reader, permissions: [...reader.permissions, "automotive.settings.manage"] };
  assert.deepEqual(groups(manager).find(group => group.name === "Configurações").entries.map(entry => entry.path),
    ["/automotive/settings"]);
  assert.deepEqual(groups({ ...manager, automotiveAccess: false }), []);
});

test("school groups preserve route guards and never include Automotive links", () => {
  const org = { kind: "martial_arts", automotiveAccess: false, permissions: [
    "martial_arts.students.read", "martial_arts.attendance.assigned.read", "martial_arts.content.manage",
    "martial_arts.store.products.manage",
  ] };
  const entries = schoolLinks(org);
  const paths = entries.map(entry => entry.path);
  assert.ok(!paths.includes("/martial-arts/students"));
  assert.ok(paths.includes("/martial-arts/students/registrations"));
  assert.ok(paths.includes("/martial-arts/attendance"));
  assert.ok(paths.includes("/martial-arts/training-routines"));
  assert.ok(paths.includes("/martial-arts/store/products"));
  assert.ok(paths.every(path => path.startsWith("/martial-arts/")));
  assert.deepEqual(navigationGroups("/martial-arts", entries).flatMap(group => group.entries.map(entry => entry.path)).sort(), paths.sort());
  assert.deepEqual(inventoryLinks(org), []);
});
