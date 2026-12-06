# GOAL 16C — Complementary acceptance (technically completed)

## Evidence review

Reuse GOAL 17E.1 actual local student/guardian creation, linking, manual payment
and reversal; isolated agreement, attendance/replacements, charges and progression
mutation coverage. Reuse 15B–15E targeted library/routine/assessment/achievement/
announcement/event integration coverage and 16C.0 options/certificate corrections.
17E.2 and 17E.3 redesign screen-load evidence alone does not prove form submission.
Remaining form submissions must be reconciled with those mutation tests before
claiming full acceptance. No screenshot matrix or full build repeated.

## Confirmed shared-media gap

Martial Arts migration 032 retains the original source consistency check:
processed uploads clear source_key, but only ready uploads may omit it.
A synthetic ready → removed transition in martial_arts_test reproduced SQLSTATE
23514. The probe was rolled back; zero synthetic rows remained. No files were
created. Automotive 018 intentionally changed only automotive, so its migration
cannot repair Martial Arts. A new Martial Arts migration needs separate approval.
Private retry/removal also retain media → job lock order whereas processing uses
job → media; these paths need focused validation/correction in this GOAL.

## Pending acceptance

- Paid-event reversal: completed in isolated PostgreSQL; see evidence below.
- Reconcile redesigned form submissions with existing mutation evidence for all
  priority workflows; exercise only genuinely uncovered paths.
- Shared public/private video lifecycle, following the constraint authorization.
- Final local readiness and precise synthetic cleanup audit.

External notifications and real payments remain prohibited. Existing operational
and demo records must not be used for mutation validation.

## Event payment evidence

`apps/api/scripts/test-event-payment-reversal.mjs` passed against verified
martial_arts_test: active synthetic enrollment, real event service registration
and approval, full manual cash payment, cancellation preserving charge/payment,
manual reversal, duplicate reversal rejection, exactly one reversal audit event,
zero remaining paid balance and independent control charge unchanged. This is
service + PostgreSQL integration, not a redesigned browser form submission.
Initial execution hit a transient query timeout; another exposed a cleanup table
name error after assertions passed. Cleanup was corrected and that exact run
removed. Final full execution passed including cleanup. Final queries found zero
synthetic students/events. No real payment, notification or local demo mutation.

## Actual local announcement form

`test-16c-announcement-local.mjs` authenticated normally with the existing owner
account and selected Martial Arts Smoke in the real Admin. A single synthetic
student without a portal account constrained the audience. Draft creation and
publication returned 201. Archive initially returned 503: API/PostgreSQL exposed
23514 portal_announcements_check1, because archive retained published_at while
the existing schema requires it only in published state. The service now clears
that active-publication marker when archiving; no schema change or existing
record update was performed. Final Chromium run passed all three 201 responses,
with zero generated notifications. Exact fixture cleanup found zero synthetic
students/announcements. API TypeScript check and git diff --check passed.
A rerun during API hot reload timed out before login; readiness was confirmed
before the successful final run. No limiter bypass or manual expiration occurred.

Remaining browser submission gaps: private materials and routines, achievement
management, targeted assessments and any store/media submissions not already
proved by prior successful tests. Migration authorization remains pending.

## Actual local training form submissions

`test-16c-routine-local.mjs` passed in Chromium with the existing owner and actual
Martial Arts Smoke organization: created a targeted routine through the redesigned
form, added two exercises, moved the second above the first, saved (201), and
verified persisted order directly in PostgreSQL. Publish, unpublish and archive
all returned 201. Only the synthetic routine and its cascading targets/exercises
were deleted. Early harness selectors were corrected (label matching and choosing
an active modality); they exposed no application defect and wrote no routine.

`test-16c-material-local.mjs` passed category creation and a targeted text material
through actual local forms, then draft/publication/unpublication/archive (201).
No file uploads were repeated here; prior private upload evidence remains reused.
Only the synthetic material/category and target rows were removed. The access
policy was untouched. Final local queries returned zero synthetic routines,
materials and categories. API readiness returned all three databases up.

Pending: targeted assessment/achievement submissions, remaining store/public media
form gaps after evidence reconciliation, and shared video correction pending
separate migration authorization. No new screenshot or build matrix was run.

## Private video locks and pending browser runs

Aligned retryTrainingVideo/removeTrainingVideo to job → media lock order, matching
processClaim/completeJob/failJob. `test-private-video-locks.mjs` passed with real
martial_arts_test: upload with private visibility, final processing failure,
retry, concurrent removal/late failure, stable removed state and rejection of
stale completion. All synthetic records/files were cleaned. API TypeScript passed.
The processed-source-null constraint remains blocked pending separately authorized
Martial Arts migration; this test does not claim to validate that path.

Achievement-definition browser run initially stopped at an ambiguous harness
label before submission. Selector scoped to form. The subsequent preflight found
login limiter attempts too high and stopped before login/fixtures. Respect normal
15-minute expiration; no counters altered. Assessment-template browser script
prepared but not run. Both remain pending and must not be claimed successful.

## Reused store coverage and login gate

Store reservation/sale/cancellation and inventory coverage comes from the
successful isolated Chromium store run recorded in GOAL 13C/13C.2 (product/SKU,
photos, stock, completed/canceled orders and released reservations, denied
instructor/cross-organization access). GOAL 17D additionally validated actual
local pickup and availability submissions (201), Admin retrieval (200), and
11-table snapshot restoration. GOAL 17E.3 changed presentation and reused those
business rules. Do not rerun a full store matrix without a specific changed path.

Prepared a combined academic browser runner for achievement-definition and
assessment-template submissions, using one ordinary login and exact synthetic
cleanup. It has not passed yet. Login remains gated by existing counters until
normal expiration; no counter deletion or workaround is authorized or used.

## Academic form defect and regression

Confirmed in actual local Chromium: clicking Save achievement did not issue POST.
Shared Button defaults to type=button, and achievement-definition save lacked
explicit submit. Added type=submit to definition save, manual recognition,
recognition correction and individual assessment save/correction buttons. Scope
is limited to those form submission controls; shared Button behavior is unchanged.

`test-16c-academic-local.mjs` passed in Martial Arts Smoke after normal limiter
expiration: achievement definition POST 201, active/archive PUT 200, assessment
template POST 201, criterion persisted, archive PUT 200. Exact synthetic cleanup
completed; Admin TypeScript passed. Individual assessment and manual recognition
submissions still need focused browser validation of the corrected controls.
Earlier harness label/organization-selection timing issues are not app defects.
No existing student awards or operational templates were changed.

## Corrected individual controls and public gallery

`test-16c-individual-local.mjs` passed actual local Chromium with a synthetic
adult student, enrollment and official progression fixture. Manual recognition
POST 201 and audited revoke/correction PUT 200 passed. Individual assessment POST
201, correction PUT 200 and publish/unpublish PUT 200 passed; corrected feedback
was verified in PostgreSQL. Synthetic awards/events, assessments/events, templates,
definitions, progression, enrollment and student were removed in FK order.

`test-16c-gallery-local.mjs` passed actual local multipart upload 201, authorized
publication PATCH 200, confirmed removal PATCH 200. Exact synthetic ID was read
from PostgreSQL; three uniquely prefixed WebP variants were deleted after DB
fixture cleanup. An initial harness attempt stalled reading response.json even
though upload succeeded; its Chromium alone was terminated and finally cleanup
completed. Final test avoids that extra body read (the UI does not read it), uses
an explicit action timeout and passed. The interrupted browser could not perform
normal logout; its revocable test session is left to normal expiration rather
than risking another preexisting session. No operational media was mutated.

## Consolidated coverage

| Priority | Evidence reused or completed |
| --- | --- |
| Enrollment/agreement changes | 17E.1 local student/guardian and successful isolated martial-plans browser mutations |
| Contract attendance, extras, replacements | successful 17E.1 isolated agreement/attendance browser coverage |
| Individual/family discounts, monthly charges, partial payments/reversals | previous finance/family-discount integration plus 17E.1 local payment/reversal |
| Private materials and routines | 16C actual local creation, targets, ordering and publication transitions |
| Assessments and achievements | 16C corrected controls and actual local individual/history/visibility mutations |
| Event registration/participation | 15E.1 and 16C.0 successful isolated browser coverage; 16C event-payment reversal integration |
| Store reservations/sales/cancellations/stock | successful 13C/13C.2 browser integration and 17D actual local requests/snapshot restoration |
| Announcements | 16C actual local targeted draft/publication/archive and exact cleanup |
| Public photos | 16C actual local upload/publication/removal; existing gallery has no in-place binary replacement action |
| Public/private processed videos | confirmed constraint defect; migration authorization pending, private lock regression passed |

Remaining technical blocker: processed Martial Arts video removal requires the
separately authorized schema change; neither a migration nor operational schema
change has been created/applied. No final technical completion claim is made.
Manual visual approval remains with user. Client schedule/content configuration
and production HTTPS/provider/device requirements remain outside this acceptance;
external push/WhatsApp and real payments stay disabled. No optional features added.

## Authorized processed-video correction — final validation

This section supersedes the earlier pending-authorization notes above. The user
separately authorized Martial Arts migration 057. Schema comparison: Automotive
009 and Martial Arts 032 originally used identical source consistency checks;
Martial Arts 047 additionally defines public/training_library visibility. The
057 constraint replacement copies Automotive 018 exactly and leaves visibility,
publication, source type and queued-upload original requirements unchanged.
No rows, metadata, associations, events or permissions are modified by the DDL.

Applied existing migrations plus 057 exclusively in martial_arts_test first.
`test-martial-video-lifecycle.mjs` passed for public and training_library scopes:
replacement invalidates stale completion, retry, processed removal, repeated
removal, shared live reference preservation, injected physical cleanup failure
and successful retry, and 12 completion/removal races per scope. Null original
for queued upload remains rejected (23514). Public get/list cannot expose private
media. Synthetic records/events/jobs and temporary files were cleaned per run.
Tests use synthetic processed buffers and real PostgreSQL; existing Automotive
ffmpeg and shared worker concurrency evidence is reused rather than repeated.

The private replacement query now respects the requested visibility rather than
always filtering public. Private removal is idempotent and runs shared tombstone
cleanup. Both domains retry cleanup at startup and each worker minute; job → media
lock order and stale claim checks remain intact. Existing orphan recovery still
uses startup reconciliation with a 24-hour grace for unreferenced replacement
outputs. Authorization checks and public/private serving boundaries are unchanged.

057 applied locally only after those regressions passed. Full JSON metadata hash
of existing local videos remained identical before/after migration; event count
remained 6 and active/pending jobs 0. No operational/DEMO video was removed.
API TypeScript check passed. Interrupted prior browser session is left to normal
expiration as instructed. No academic/financial/store/Automotive regression rerun.

Focused regression command (run each scope separately or sequentially):

```sh
docker run --rm --network meuprojeto_database-test --env-file .env.internal.test \
  -e NODE_ENV=test -e PLATFORM_DB_CLUSTER=test -e VIDEO_TEST_VISIBILITY=training_library \
  -v "$PWD/apps/api/src:/workspace/apps/api/src:ro" \
  -v "$PWD/apps/api/scripts:/workspace/apps/api/scripts:ro" \
  --entrypoint sh platform-workspace-dev:node26.13.1-pnpm10.34.9 \
  -c 'cd /workspace/apps/api && node --import tsx scripts/test-martial-video-lifecycle.mjs'
```

Use `VIDEO_TEST_VISIBILITY=public` for institutional scope. Poster-file coverage
also passed in both scopes; fixture storage directories ended empty before removal.

Final disposition: remaining processed-video blocker resolved. Worker rebuilt and
recreated; API readiness HTTP 200 with all three databases up; application and
PostgreSQL health checks healthy. External push remains disabled. git diff --check
passed. Earlier pending notes describe intermediate states and are superseded by
this authorized correction. Manual visual acceptance remains with the user;
production HTTPS/provider/device checks and client configuration remain separate.
