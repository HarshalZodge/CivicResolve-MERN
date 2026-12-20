# Maintenance roadmap

These proposals follow the [documented limitations](README.md#remaining-limitations). They are open work with no scheduled release date.

## Support older complaint records

Add a fixture without a tracking token hash or resolution image. Verify that the signed-out timeline loads with personal fields hidden and that staff can resolve the complaint without overwriting the original photo.

## Check development dependencies

Run `npm audit` and `npm audit --omit=dev` in `server/`. Compare the results with the previous audit in the README. If the nodemon dependency chain still has advisories, test a compatible update and record the before and after results.

## Prepare for multiple API instances

Keep the local limiter available for development. Add an optional shared store with an integration test that alternates requests across two API instances and verifies one combined limit and a reset after the time window.

## Before tagging a release

- Confirm the repository licence and third-party notices.
- Require passing API tests, frontend tests, lint and production build on the candidate commit.
- Follow the README from a clean checkout with a disposable database. Verify reporting, tracking, staff resolution and analytics using fictional data.
- Record the commit, migration steps, known limitations and rollback instructions in the release notes.
