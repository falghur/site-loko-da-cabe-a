import argon2 from "argon2";

const PASSWORD_HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$Um5UvbjOzas6iIXeWx1olA$3m67NIK5EQqLnzXtpJin5oWxbcL5hIXPKTTDNtJZXsU";

export function hashAdminPassword(password: string): Promise<string> {
  return argon2.hash(password, PASSWORD_HASH_OPTIONS);
}

export async function verifyAdminPassword(hash: string | undefined, password: string): Promise<boolean> {
  return argon2.verify(hash ?? DUMMY_PASSWORD_HASH, password).catch(() => false);
}
