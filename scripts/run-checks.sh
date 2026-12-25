#!/usr/bin/env bash
# Runs the same checks as the PR workflows (.github/workflows/lint-and-test.yml,
# build-check.yml, pr-version.yml,
# verification.yml's script tests) on this machine, for the parts of the repo a
# change touches. Run it from anywhere inside the repo.
#
#   run-checks.sh                 # pick areas from the diff against main
#   run-checks.sh mobile export   # run only these areas
#   run-checks.sh all             # every area
#   run-checks.sh fingerprint     # print an ID for the code as it is now,
#                                 # uncommitted and untracked files included
#   run-checks.sh since <id>      # run only what changed since that ID can affect
#
# DRY_RUN=1 prints what would run and stops.
#
# Areas:
#   api      shared-types build, prisma generate, lint, jest, nest build
#   e2e      API e2e tests against a throwaway "yuji_e2e" database in the local
#            docker-compose Postgres (port 5433); your dev "yuji" data is untouched
#   mobile   expo lint, tsc, test:ui
#   export   npx expo export --platform all (CI's mobile build check; slow)
#   infra    tsc, tests, cdk synth (no AWS credentials needed)
#   release  tests for the scripts in .github/scripts
#
# Every area runs even if an earlier one fails. Exit code is non-zero if any failed.
# Logs: $LOG_DIR (printed at the end); the tail of each failing log is printed.

set -u
ROOT=$(git rev-parse --show-toplevel) || exit 2
cd "$ROOT" || exit 2

LOG_DIR=${LOG_DIR:-$(mktemp -d "${TMPDIR:-/tmp}/yuji-checks.XXXXXX")}
RESULTS=()
FAILED=0

want_node=$(tr -d 'v \n' < .nvmrc)
have_node=$(node -v | tr -d 'v' | cut -d. -f1)
if [ "$have_node" != "${want_node%%.*}" ]; then
  echo "warning: node $(node -v) but .nvmrc wants $want_node; CI uses .nvmrc" >&2
fi

detect_areas() {
  local base files
  base=$(git merge-base HEAD origin/main 2>/dev/null || git merge-base HEAD main 2>/dev/null)
  files=$( { [ -n "$base" ] && git diff --name-only "$base"; git diff --name-only; git diff --name-only --cached; git ls-files --others --exclude-standard; } | sort -u)
  local a=""
  while IFS= read -r f; do
    case "$f" in
      apps/api/*) a="$a api e2e" ;;
      apps/shared-types/*) a="$a api e2e mobile export" ;;
      apps/mobile/*) a="$a mobile export" ;;
      infra/*) a="$a infra" ;;
      .github/scripts/*) a="$a release" ;;
      package.json|package-lock.json|.nvmrc) a="$a api e2e mobile export infra" ;;
    esac
  done <<< "$files"
  echo "$a" | tr ' ' '\n' | grep -v '^$' | sort -u | tr '\n' ' '
}

# A git tree of the working files (ignored files left out), built in a throwaway
# index so the real index is untouched.
fingerprint() {
  local dir id
  dir=$(mktemp -d "${TMPDIR:-/tmp}/yuji-index.XXXXXX") || return 1
  id=$(export GIT_INDEX_FILE="$dir/index"; git read-tree HEAD && git add -A . && git write-tree)
  local status=$?
  rm -rf "$dir"
  echo "$id"
  return $status
}

# Sets AREAS (run in full) and MOBILE_TESTS, API_TESTS, E2E_TESTS, INFRA_TESTS
# (single files, relative to their package) from what changed since a fingerprint.
plan_since() {
  local now files f a=""
  now=$(fingerprint) || exit 2
  files=$(git diff --name-only --no-renames "$1" "$now") || exit 2
  while IFS= read -r f; do
    case "$f" in
      ''|*.md|docs/*|site/*) ;;
      # A deleted test file has nothing to run, so it falls through to its area.
      apps/mobile/scripts/*.test.mjs)
        [ -f "$f" ] && MOBILE_TESTS="$MOBILE_TESTS ${f#apps/mobile/}" || a="$a mobile" ;;
      apps/mobile/scripts/*) a="$a mobile" ;;
      apps/mobile/*) a="$a mobile export" ;;
      apps/api/src/*.spec.ts)
        [ -f "$f" ] && API_TESTS="$API_TESTS ${f#apps/api/}" || a="$a api" ;;
      apps/api/test/*.e2e-spec.ts)
        [ -f "$f" ] && E2E_TESTS="$E2E_TESTS ${f#apps/api/}" || a="$a e2e" ;;
      apps/api/test/*) a="$a e2e" ;;
      apps/api/*) a="$a api e2e" ;;
      apps/shared-types/*) a="$a api e2e mobile export" ;;
      infra/test/*.test.ts)
        [ -f "$f" ] && INFRA_TESTS="$INFRA_TESTS ${f#infra/}" || a="$a infra" ;;
      infra/*) a="$a infra" ;;
      .github/scripts/*) a="$a release" ;;
      package.json|package-lock.json|.nvmrc) a="$a api e2e mobile export infra" ;;
    esac
  done <<< "$files"
  AREAS=$(echo "$a" | tr ' ' '\n' | grep -v '^$' | sort -u | tr '\n' ' ')
}

has_area() { case " $AREAS " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }

# step <area> <label> <command...>: runs in a subshell, logs, records the result
step() {
  local area=$1 label=$2; shift 2
  local log="$LOG_DIR/${area}-$(echo "$label" | tr ' /' '__').log"
  printf '  %-34s' "$label"
  local start=$SECONDS
  if ( "$@" ) > "$log" 2>&1; then
    echo "ok ($((SECONDS - start))s)"
    RESULTS+=("PASS  $area: $label")
    return 0
  else
    echo "FAILED ($((SECONDS - start))s)  -> $log"
    RESULTS+=("FAIL  $area: $label  ($log)")
    FAILED=1
    echo "    ----- last 40 lines -----"
    tail -n 40 "$log" | sed 's/^/    /'
    echo "    -------------------------"
    return 1
  fi
}

shared_types() { npm run build -w shared-types; }

run_api() {
  echo "api"
  step api "build shared-types" shared_types || return
  step api "prisma generate" bash -c 'cd apps/api && npx prisma generate' || return
  lint_api
  step api "jest" bash -c 'cd apps/api && npm test -- --silent'
  step api "nest build" bash -c 'cd apps/api && npm run build'
}

lint_api() {
  local before after
  before=$(git status --porcelain apps/api)
  step api "lint (npm run lint, --fix)" bash -c 'cd apps/api && npm run lint'
  after=$(git status --porcelain apps/api)
  if [ "$before" != "$after" ]; then
    echo "    note: api lint runs with --fix and changed files; review them with git diff apps/api"
    RESULTS+=("NOTE  api: lint --fix edited files")
  fi
}

# The *_files functions cover a change that only touched test files.
run_api_files() {
  echo "api (changed tests)"
  step api "build shared-types" shared_types || return
  step api "prisma generate" bash -c 'cd apps/api && npx prisma generate' || return
  lint_api
  step api "jest (changed files)" bash -c "cd apps/api && npx jest $API_TESTS"
}

run_mobile_files() {
  echo "mobile (changed tests)"
  step mobile "expo lint" bash -c 'cd apps/mobile && npm run lint'
  step mobile "typecheck" bash -c 'cd apps/mobile && npm run typecheck'
  step mobile "tests (changed files)" bash -c "cd apps/mobile && node --experimental-strip-types --import ./scripts/alias-loader.mjs --test $MOBILE_TESTS"
}

run_infra_files() {
  echo "infra (changed tests)"
  step infra "typecheck" bash -c 'cd infra && npm run typecheck'
  step infra "tests (changed files)" bash -c "cd infra && npx tsx --test $INFRA_TESTS"
}

run_e2e() {
  echo "e2e"
  if ! docker info > /dev/null 2>&1; then
    echo "  skipped: Docker isn't running (start Docker Desktop, then rerun: run-checks.sh e2e)"
    RESULTS+=("SKIP  e2e: Docker not running")
    return
  fi
  step e2e "build shared-types" shared_types || return
  step e2e "start postgres (5433)" docker compose -f apps/api/docker-compose.yml up -d --wait || return
  step e2e "create yuji_e2e database" bash -c '
    cd apps/api
    exists=$(docker compose exec -T db psql -U yuji -d yuji -tAc "SELECT 1 FROM pg_database WHERE datname = '"'"'yuji_e2e'"'"'")
    [ "$exists" = 1 ] || docker compose exec -T db psql -U yuji -d yuji -c "CREATE DATABASE yuji_e2e"' || return
  local url="postgresql://yuji:yuji@localhost:5433/yuji_e2e?schema=public"
  step e2e "prisma generate" bash -c 'cd apps/api && npx prisma generate' || return
  step e2e "prisma migrate deploy" env DATABASE_URL="$url" bash -c 'cd apps/api && npx prisma migrate deploy' || return
  # Arguments, if any, are the only suites to run.
  step e2e "test:e2e" env DATABASE_URL="$url" FOLLOW_TEST_DATABASE_URL="$url" SEARCH_TEST_DATABASE_URL="$url" \
    bash -c "cd apps/api && npm run test:e2e -- $*"
}

run_mobile() {
  echo "mobile"
  step mobile "expo lint" bash -c 'cd apps/mobile && npm run lint'
  step mobile "typecheck" bash -c 'cd apps/mobile && npm run typecheck'
  step mobile "test:ui" bash -c 'cd apps/mobile && npm run test:ui'
}

run_export() {
  echo "export"
  # CI writes to dist/; use a temp dir so a local dist/ isn't clobbered.
  step export "expo export --platform all" bash -c "cd apps/mobile && npx expo export --platform all --output-dir '$LOG_DIR/export'"
}

run_infra() {
  echo "infra"
  step infra "typecheck" bash -c 'cd infra && npm run typecheck'
  step infra "tests" bash -c 'cd infra && npm test'
  step infra "cdk synth" bash -c 'cd infra && npx cdk synth --quiet'
}

run_release() {
  echo "release"
  step release "workflow-script tests" node --test .github/scripts/*.test.mjs
}

MOBILE_TESTS="" API_TESTS="" E2E_TESTS="" INFRA_TESTS=""

if [ $# -eq 0 ]; then
  AREAS=$(detect_areas)
  if [ -z "$AREAS" ]; then
    echo "No changed files map to a CI area (docs-only change?). Pass areas explicitly to run anyway."
    exit 0
  fi
  echo "Areas from the diff against main: $AREAS"
elif [ "$1" = fingerprint ]; then
  fingerprint
  exit
elif [ "$1" = since ]; then
  # Old unreferenced trees can be garbage collected; then there's nothing to compare.
  if ! git cat-file -e "${2:-none}^{tree}" 2>/dev/null; then
    echo "Unknown fingerprint '${2:-}'. Run the checks without 'since'." >&2
    exit 2
  fi
  plan_since "$2"
  if [ -z "$AREAS$MOBILE_TESTS$API_TESTS$E2E_TESTS$INFRA_TESTS" ]; then
    echo "Nothing changed since $2 that a check covers."
    exit 0
  fi
  echo "Areas changed since $2: ${AREAS:-none}"
  echo "Test files changed:${MOBILE_TESTS}${API_TESTS}${E2E_TESTS}${INFRA_TESTS}"
elif [ "$1" = all ]; then
  AREAS="api e2e mobile export infra release"
else
  AREAS="$*"
fi

[ -n "${DRY_RUN:-}" ] && exit 0

# A full area run already includes its changed test files.
if [ -n "$API_TESTS" ] && ! has_area api; then run_api_files; fi
if [ -n "$E2E_TESTS" ] && ! has_area e2e; then run_e2e $E2E_TESTS; fi
if [ -n "$MOBILE_TESTS" ] && ! has_area mobile; then run_mobile_files; fi
if [ -n "$INFRA_TESTS" ] && ! has_area infra; then run_infra_files; fi

for area in $AREAS; do
  case "$area" in
    api) run_api ;;
    e2e) run_e2e ;;
    mobile) run_mobile ;;
    export) run_export ;;
    infra) run_infra ;;
    release) run_release ;;
    *) echo "unknown area: $area" >&2; FAILED=1 ;;
  esac
done

echo
echo "Summary"
printf "  %s\n" ${RESULTS[@]+"${RESULTS[@]}"}
echo "Logs: $LOG_DIR"
exit $FAILED
