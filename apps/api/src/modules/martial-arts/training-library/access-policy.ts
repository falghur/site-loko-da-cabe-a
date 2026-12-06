/**
 * Central boundary for student access to private training content.
 * Central gate for operational student delivery. Tuition rules are evaluated
 * per student and modality by TrainingLibraryEligibility before content leaves
 * the private library boundary.
 */
export class TrainingLibraryAccessPolicy {
  canReleaseToStudents(configuredEnabled: boolean, policyConfigured: boolean) {
    return configuredEnabled && policyConfigured;
  }

}
