import { BadRequestException, ConflictException, HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { sql } from "@platform/database";

export type Fragment = ReturnType<typeof sql>;
export function conditions(parts: Fragment[]) {
  return parts.length ? sql`WHERE ${sql.join(parts, sql` AND `)}` : sql``;
}

export function searchValue(value: string) {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

export function pageResult<T extends Record<string, unknown>>(rows: T[], page: number, pageSize: number) {
  return { items: rows.slice(0, pageSize), page, pageSize, hasMore: rows.length > pageSize };
}

export function missing() {
  return new NotFoundException("Registro não encontrado.");
}

export function databaseError(error: unknown): never {
  if (error instanceof HttpException) throw error;
  const cause = error instanceof Error && error.cause ? error.cause : error;
  const code = typeof cause === "object" && cause && "code" in cause ? cause.code : undefined;
  if (code === "23505") throw new ConflictException("Já existe um registro com esse identificador ou nome.");
  if (code === "23503") throw new ConflictException("Referência incompatível ou já utilizada pelo estoque.");
  if (code === "23514" || code === "22003") throw new BadRequestException("Dados incompatíveis com as regras do estoque.");
  if (code === "40001" || code === "40P01") throw new ConflictException("O registro mudou. Consulte a versão atual.");
  throw new ServiceUnavailableException("Estoque indisponível.");
}
