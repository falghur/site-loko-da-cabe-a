# Automotive processed video removal

Migration `018_processed_video_removal.sql` broadens the existing source consistency
constraint for removal tombstones only. Processing intentionally consumes and
clears `source_key`; previously only `ready` uploads could have no original.
Changing such a record to `removed` therefore raised PostgreSQL 23514. A service
change cannot represent that legitimate state without changing this constraint
or falsifying the original file reference.

The migration preserves every row, metadata field, association and event. It
does not grant privileges. Other source types and publication checks remain
unchanged. Queued/processing uploads still require an original source.

Validated in `automotive_test`: existing migrations plus 018 apply successfully;
a synthetic ready upload with null source can become removed; changing that
record to queued without a source remains rejected. The transaction was rolled
back and zero synthetic records remain.

Migration 018 subsequently applied successfully to local `automotive`, after the
isolated lifecycle checks passed. No other domain or production migration ran.

Automotive lifecycle operations acquire processing-job row locks before media
row locks. Replacement keeps its existing organization advisory lock before
that pair. Claim, completion and failure already follow job → media order.
Removal invalidates the claim token and cancels pending/running jobs in the same
transaction as its tombstone. A stale worker cannot commit ready state; processJob
cleans its uniquely named unpublished outputs after completion is rejected.
Repeated removal of an existing tombstone succeeds without another event.

Tombstones retain original, processed and poster keys for retryable file cleanup.
Before physical deletion, cleanup checks all nonremoved video records across
organizations in the same domain. Shared keys remain while live references exist.
The worker retries tombstone cleanup every minute and startup retries it too.
Replacement and source consumption check live references before deleting files.
If their immediate cleanup fails, the existing orphan reconciler retries at
startup after a 24-hour grace period. No new schema or permissions are required
for this existing recovery mechanism. Removal retains metadata, associations and
events, while list/playback authorization excludes tombstones.

`apps/api/scripts/test-video-lifecycle.mjs` runs only against verified
`automotive_test` and uses a temporary isolated storage root. It exercises service
methods against real PostgreSQL: replacement invalidates old completion; failed
processing retries; concurrent removal/failure; repeated removal; processed
removal; shared references; injected filesystem failure and successful cleanup
retry. Twelve concurrent completion/removal races all ended removed and rejected
stale completion. Fixtures, jobs, events and isolated files were cleaned.
The outputs in concurrency tests are synthetic buffers, not a fresh ffmpeg run;
actual ffmpeg conversion to ready was already validated earlier in GOAL 16B.
API TypeScript check passed. Existing public and leads acceptance evidence was
reused; no operational/demo videos were removed for validation.

Final local readiness: HTTP 200, core/automotive/martialArts up. Worker rebuilt
and recreated with no pending jobs before replacement. A transient database
connection timeout interrupted API hot reload; restarting API restored all
health checks. Final Automotive integrity queries found zero orphan jobs and
zero orphan events. No operational/demo video was used for mutation testing.
