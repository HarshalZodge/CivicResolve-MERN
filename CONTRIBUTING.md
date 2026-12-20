# Contributing to CivicResolve

Start from `mern-migration` and open a pull request against that branch. The active API lives in `server/` and the React app in `frontend/`. The Python code in `backend/` is historical.

## Run the checks

Use the latest Node 22.x release. From the repository root run these commands in order.

```sh
cd server
npm ci
npm test
cd ../frontend
npm ci
npm test
npm run lint
npm run build
```

The API tests use mongodb-memory-server. Allow time for the first MongoDB binary download. Keep production credentials out of test runs. For a manual walkthrough follow the [local setup guide](README.md#installation--local-setup) with a disposable database.

## Pick a change

See the [roadmap](ROADMAP.md). A small first contribution is a regression test in `frontend/tests/apiHelpers.test.ts` for a previously unhandled API error response. Include a realistic synthetic input and assert the exact message a resident should see.

## Review checklist

- Explain how to reproduce the problem and what changes for users.
- Include the commands you ran, results and skipped checks. Flag schema changes and migration needs.
- For workflow changes, submit a fictional report, update it as staff and compare the resident timeline with the signed-out view. Check that private fields stay hidden.
- Use synthetic images and locations. Remove credentials, tracking tokens and identifying information from logs and screenshots.

[Report sensitive issues privately](SECURITY.md#report-a-concern).
