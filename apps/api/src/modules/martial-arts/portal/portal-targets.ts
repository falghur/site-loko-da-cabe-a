import { BadRequestException, ConflictException } from "@nestjs/common";
import { sql } from "@platform/database";
import type { DatabaseService } from "../../../core/database/database.service.js";
import type { PortalGrant } from "./portal-types.js";

export async function validatePortalTargets(database: DatabaseService, organizationId: string, grants: readonly PortalGrant[]) {
  const school = database.connections.martialArts.db;
  for (const grant of grants) {
    if (grant.kind === "student") {
      const { rows: [student] } = await school.execute<{ minor: boolean }>(sql`
        SELECT date_of_birth > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date AS minor
        FROM platform.students WHERE organization_id=${organizationId} AND id=${grant.studentId}
      `);
      if (!student) throw new BadRequestException("O aluno selecionado não existe nesta escola.");
      if (student.minor !== grant.childAccountAuthorized) {
        throw new ConflictException(student.minor
          ? "Conta individual de menor exige autorização explícita da escola."
          : "A autorização de conta individual só se aplica a menores de idade.");
      }
      if (student.minor && (grant.financialAccess || grant.contractAccess)) {
        throw new BadRequestException("Contas individuais de menores não podem receber acesso financeiro ou contratual.");
      }
      continue;
    }

    if (grant.guardianId && !grant.studentId) {
      const { rows } = await school.execute(sql`SELECT 1 FROM platform.guardians WHERE organization_id=${organizationId} AND id=${grant.guardianId}`);
      if (!rows.length) throw new BadRequestException("O responsável selecionado não existe nesta escola.");
    }
    if (!grant.studentId || !grant.guardianId) continue;

    const { rows: [relationship] } = await school.execute<{ authorizedContact: boolean; responsiblePayer: boolean }>(sql`
      SELECT authorized_contact AS "authorizedContact", responsible_payer AS "responsiblePayer"
      FROM platform.student_guardians WHERE organization_id=${organizationId}
        AND student_id=${grant.studentId} AND guardian_id=${grant.guardianId}
    `);
    if (!relationship) throw new ConflictException("O vínculo entre responsável e aluno precisa existir e ser confirmado no cadastro escolar.");
    if ((grant.personalAccess || grant.academicAccess || grant.contractAccess) && !relationship.authorizedContact) {
      throw new ConflictException("A ficha escolar ainda não autoriza este responsável para informações pessoais ou acadêmicas.");
    }
    if (grant.financialAccess && !relationship.responsiblePayer) {
      throw new ConflictException("A ficha escolar não identifica este responsável como pagador.");
    }
  }
}

