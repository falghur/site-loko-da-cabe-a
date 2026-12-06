import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { demoRegistryOrg, demoSeedName, deterministicId, ensureOwned, portalPassword } from "./demo-data-common.mjs";

export async function ensureDemoActor(client) {
  const actorId = deterministicId(demoSeedName, "core", "seed-actor");
  const collision = await client.query(
    "SELECT id FROM platform.users WHERE id=$1 OR email=$2 OR username=$3 LIMIT 2",
    [actorId, "demo-data-actor@example.com", "demo-data-actor"]);
  if (collision.rows.some(row => row.id !== actorId)) throw new Error("Identidade do ator demo colide com usuário existente; nenhum dado foi alterado.");
  const passwordHash = await hashAdminPassword(portalPassword());
  const { row } = await ensureOwned(client, demoRegistryOrg, "users", { id: actorId }, {
    id: actorId, email: "demo-data-actor@example.com", username: "demo-data-actor",
    name: "DEMO — Ator do seed local", password_hash: passwordHash, is_active: false,
  });
  if (row.is_active !== false) throw new Error("O ator de seed deve permanecer inativo.");
  return actorId;
}
