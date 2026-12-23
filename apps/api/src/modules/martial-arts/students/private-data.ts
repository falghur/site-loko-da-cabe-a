import { decryptAssessment, encryptAssessment, requireAssessmentKey } from '../assessments/crypto.js';

export type StudentPrivateField = 'emergency_contact' | 'observations' | 'portrait';

export function studentPrivateScope(organizationId: string, studentId: string, field: StudentPrivateField) {
  return `martial-student:${organizationId}:${studentId}:${field}:v1`;
}

export function encryptStudentPrivateText(value: string | null, organizationId: string, studentId: string, field: StudentPrivateField) {
  requireAssessmentKey();
  if (value === null) return null;
  return encryptAssessment(value, studentPrivateScope(organizationId, studentId, field));
}

export function decryptStudentPrivateText(ciphertext: string | null, organizationId: string, studentId: string, field: StudentPrivateField) {
  requireAssessmentKey();
  if (ciphertext === null) return null;
  const value: unknown = decryptAssessment(ciphertext, studentPrivateScope(organizationId, studentId, field));
  if (typeof value !== 'string') throw new Error('Registro privado do aluno indisponível.');
  return value;
}
