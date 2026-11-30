# Person A integration: contests and scores

This note defines the boundary between Person A's problem/judge/AI modules and Person B's contest and leaderboard backend.

## Contest problem links

The contests API stores `contest_id` and Person A's `problem_id` UUID in `contest_problems`. There is intentionally no foreign key to Person A's problems table, so the two modules can migrate independently. Before linking, the caller must verify that the problem exists and is suitable for the contest. An administrator links/unlinks it with:

- `POST /api/v1/admin/contests/{contest_id}/problems/{problem_id}`
- `DELETE /api/v1/admin/contests/{contest_id}/problems/{problem_id}`

Both require an administrator bearer token. Contest details return the linked UUIDs in `problem_ids`. Create as a draft, validate and link at least one Person A problem, then publish. The backend freezes problem links once users have registered and rejects a contest score if its `problem_id` is not linked to the supplied `contest_id`.

## Judge score ingestion

Configure the same random `INTERNAL_INTEGRATION_TOKEN` in this API and Person A's judge service. Send it as `X-Internal-Token` to `POST /api/v1/integration/submission-scores`. An authenticated administrator can also call the endpoint for controlled maintenance.

Example payload:

```json
{
  "external_submission_id": "d87037e1-8cc5-45f0-a478-b8af8ef7de45",
  "user_id": "eecb9599-d4b1-4695-8847-2e5fa52ecebd",
  "problem_id": "38bd7275-4bf9-4d1a-95ad-42efb77ac2f4",
  "problem_title": "Example problem",
  "contest_id": "ec539e5c-a050-4a57-a77f-5bf1dbfcfbaf",
  "verdict": "ACCEPTED",
  "score_awarded": 100,
  "penalty_seconds": 300,
  "execution_time_ms": 42,
  "memory_kb": 2048,
  "language": "python",
  "difficulty": "medium",
  "is_first_solve_for_problem": true,
  "submitted_at": "2026-11-30T12:30:00Z"
}
```

Send one record per finalized judge submission, with a stable unique submission UUID and the judge's UTC submission timestamp. For a contest record, the user must have an active registration, the contest must contain that problem, and the timestamp must fall inside the contest window. If the user is participating in any active contest, the payload must include the matching `contest_id`; otherwise the backend rejects the record. Repeating the same payload is idempotent; reusing the ID with different data returns a conflict. Do not let a browser or learner call this endpoint or supply trusted scores.

`score_awarded` is the score for this problem submission, not a cumulative user total. Contest scoring uses the earliest accepted result per problem for `standard_icpc` (one point per solved problem), and the best accepted result per problem for `ioi_points`. `time_bonus` adds the best accepted points and the configured time bonus: `scoring_config.time_bonus_per_minute` multiplied by the whole contest minutes remaining at each selected solve. The judge supplies `penalty_seconds` as the accrued penalty for that problem at the accepted submission; the backend sums those per-problem values.

After accepting a new record, the backend updates profile submission/solve counters, contest participant score/solved/penalty/time/rank fields, and contest-win counts. Leaderboards read trusted accepted records or those derived participant totals; empty tables produce empty rankings. Rating and streak values are not inferred from submissions because no rating or streak algorithm has been agreed yet.

## AI active-contest check

Person A's authenticated AI service calls `GET /api/v1/integration/users/{user_id}/active-contest` with `X-Internal-Token`. If `in_active_contest` is true, reject problem-specific AI help for that user. The check uses the API server's UTC clock and registered, published, non-cancelled contests; hiding a UI control is not a substitute for this backend check.

## Leaderboards and cache

- `GET /api/v1/leaderboards?scope=global|weekly|monthly` ranks users with accepted trusted submissions. Weekly and monthly windows use UTC calendar boundaries.
- `GET /api/v1/leaderboards/contests/{contest_id}` returns registered contest participants, including participants with zero accepted score.
- Global, weekly, and monthly lists sum the best accepted score per distinct problem for each user. Redis is optional; set `REDIS_URL` to enable a short-lived cache. PostgreSQL remains authoritative, and the app falls back to direct database reads when Redis is unset or unavailable.
