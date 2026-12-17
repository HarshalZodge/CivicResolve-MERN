# Working on CivicResolve

Follow the [development setup](README.md#development-setup). Use fictional locations, reports and images. Keep API keys out of commits and screenshots.

## First contribution

Try a new offline classification case in `backend/tests/test_fallback.py`. For example, check that a failed streetlamp reaches the electrical department. If a phrase is misclassified, include the smallest example that reproduces it and explain the expected routing.

## Before opening a pull request

1. Create a branch for one change. Describe the issue and how to reproduce it.
2. From `backend`, run `python -m unittest discover -s tests -v`.
3. From `frontend`, run `npm ci` and `npm run build` for web changes.
4. For workflow changes, submit a fictional complaint, record the tracking ID, update the ticket as staff and check the resident timeline.
5. Include test results, any skipped checks and redacted screenshots for visible changes. Flag schema changes and migration needs.

Report sensitive issues [privately](SECURITY.md).

## Container smoke test

From the root, run `sh scripts/check-demo.sh` with Docker and curl installed. This builds the image, runs the offline tests and checks both HTTP endpoints on a temporary local port. The container is removed on exit.
