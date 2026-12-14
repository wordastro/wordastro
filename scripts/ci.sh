#!/bin/sh
# Local CI: runs the same checks the old GitHub Actions workflow did, in order,
# and stops at the first failure. The user does not want GitHub Actions.
#   sh scripts/ci.sh
# Set CI_E2E=1 to also run the browser end-to-end tests against the node profile.
set -eu

cd "$(dirname "$0")/.."

step() {
  echo ""
  echo "==> $1"
}

step "Lint"
bun run lint

# Compiled catalogs are committed modules (no fs reads at runtime); they must match the PO files.
step "Translation catalogs compiled"
bun run locale:compile
git diff --exit-code -- packages/i18n/locales

step "Typecheck"
bun run typecheck

# Both batch modes run because wrangler is a devDependency and provides local D1, R2 and KV.
step "API batch tests (bindings + no-bindings)"
sh scripts/hono-batch.sh both

# `verify` includes lint, check:names, check:platform, check:admin-ui, check:hono,
# check:api-routes, check:english and the test suite.
step "Verify"
bun run verify

step "Build node profile"
bun --filter @wa/web build

step "Build cloudflare profile"
WA_PLATFORM=cloudflare bun --filter @wa/web build

if [ "${CI_E2E:-0}" = "1" ]; then
  step "Browser e2e (node profile)"
  bun run test:e2e:browser --project node
fi

echo ""
echo "CI passed."
