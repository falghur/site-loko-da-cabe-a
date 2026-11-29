import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { readHidden } from "@platform/auth-security/terminal";
import { Buffer } from "node:buffer";
import { normalizeAdminEmail, isValidAdminEmail } from "@platform/auth-security/admin-input";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { createDatabasePool } from "./database.mjs";

async function main() {
  const prompts = createInterface({ input: stdin, output: stdout });
  try {
    const name = (await prompts.question("Nome do administrador: ")).trim();
    const email = normalizeAdminEmail(await prompts.question("E-mail do administrador: "));
    prompts.close();

    if (!name || name.length > 120) throw new Error("Nome inválido.");
    if (!isValidAdminEmail(email)) throw new Error("E-mail inválido.");

    const password = await readHidden("Senha (mínimo 14 bytes): ");
    const confirmation = await readHidden("Confirme a senha: ");
    if (Buffer.byteLength(password, "utf8") < 14 || Buffer.byteLength(password, "utf8") > 1_024) {
      throw new Error("A senha deve ter entre 14 e 1.024 bytes.");
    }
    if (password !== confirmation) throw new Error("As senhas não coincidem.");

    const passwordHash = await hashAdminPassword(password);
    const pool = createDatabasePool();
    try {
      await pool.query("INSERT INTO admin_users (name, email, password_hash) VALUES ($1, $2, $3)", [
        name,
        email,
        passwordHash,
      ]);
    } finally {
      await pool.end();
    }

    console.info("Administrador criado.");
  } finally {
    prompts.close();
  }
}

main().catch((error) => {
  if (error?.code === "23505") {
    console.error("Não foi possível criar o administrador. Este e-mail já está cadastrado.");
  } else if (
    [
      "Operação cancelada.",
      "A criação segura exige um terminal interativo.",
      "Nome inválido.",
      "E-mail inválido.",
      "A senha deve ter entre 14 e 1.024 bytes.",
      "As senhas não coincidem.",
    ].includes(error?.message)
  ) {
    console.error(error.message);
  } else {
    console.error("Falha ao criar administrador. Verifique as migrations e o acesso ao banco.");
  }
  process.exitCode = 1;
});
