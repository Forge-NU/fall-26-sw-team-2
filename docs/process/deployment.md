# Deployment (AWS staging)

The API runs on AWS in one **staging** environment, which the team's phones and demos
use. Everything is defined with the AWS CDK in [`infra/`](../../infra), and merging to
`main` deploys it. The mobile app isn't covered here; see
[release-process.md](../release-process.md).

## What's running

```
phone / Expo Go ──HTTPS──▶ API Gateway (HTTP API) ──VPC link──▶ Fargate task (API)
                                                                       │        │
                                                      S3 media bucket ◀┘        └▶ RDS Postgres
EventBridge Scheduler (hourly) ──▶ Fargate task (stories cleanup) ──▶ same bucket and database
```

The stacks (`infra/lib/`):

| Stack | What's in it | Deployed by |
|---|---|---|
| `YujiStagingData` | VPC, media bucket `yuji-media-<account>`, Postgres (`db.t4g.micro`), the database, Clerk and Geoapify secrets | Hand only. It has termination protection. |
| `YujiStagingApi` | ECS cluster and service, the HTTP API with its VPC link and Cloud Map namespace, the hourly cleanup schedule | CI on every merge to `main` |
| `YujiCi` | `yuji-github-deploy`, the IAM user GitHub Actions deploys as. It can only assume CDK's deploy roles. | Hand only |
| `YujiBudget` (optional) | A monthly cost alert email. Not deployed on staging, where the budget was made in the console. | Hand only, with `-c yuji:budgetEmail=...` |

- **The API URL** is the `ApiUrl` output of `YujiStagingApi`, an
  `https://<id>.execute-api.us-east-2.amazonaws.com` address. API Gateway gives us HTTPS
  without owning a domain. It sends every request to the task through a VPC link, finding
  the task through Cloud Map (`api.yuji.internal`). Until #216 INF-2 this was a load
  balancer behind CloudFront, which cost about twice as much.
- **Limits:** API Gateway passes at most 50 requests a second (bursts of 100) to the task
  and answers 429 past that. The API also limits each user per route (SEC-1). Requests
  time out after 30 seconds, and bodies are capped at 10 MB (uploads go straight to S3).
- **There's no NAT gateway.** The API tasks run in public subnets with public IPs (for
  outbound calls), but their security group only accepts traffic from the VPC link. The database is in isolated subnets with no internet
  route, and only the API's security group can reach it.
- **Secrets** come from Secrets Manager into the task as environment variables. Nothing
  secret is in the repo or in plain text in the task definition. The image's entrypoint
  builds `DATABASE_URL` from the `DB_*` values (`apps/api/docker/entrypoint.sh`).
- **Migrations** run when each new API task starts (`apps/api/docker/start.sh`), before the
  server listens. Prisma holds a lock while migrating, so two tasks never apply the same
  one. If a migration fails, the task exits, never gets healthy, and ECS rolls the
  deployment back to the previous version. Review migrations carefully, because a
  migration that half-applied before failing has to be fixed by hand.

## Cost

Rough us-east-2 prices at demo-level traffic:

| Piece | ≈ per month |
|---|---|
| Postgres `db.t4g.micro`, 20 GB | $14 |
| Fargate, 0.25 vCPU / 0.5 GB, always on | $8 |
| Public IPv4 address (task) | $4 |
| Secrets Manager (2 secrets) | $1 |
| API Gateway (about $1 per million requests), Cloud Map's private DNS zone | ~$1 |
| S3, ECR, logs, cleanup task | ~$1–2 |
| **Total** | **≈ $28** |

To pause between demos: scale the service to 0
(`aws ecs update-service --cluster <ClusterName> --service <ServiceName> --desired-count 0`)
and stop the database in the RDS console. A stopped database starts itself again after
7 days, and the task's IP address stops charging while there's no task. The next CI
deploy sets the service back to 1 task.

## Day to day

- **Deploying:** merge to `main`. The **Deploy API** workflow (`.github/workflows/deploy-api.yml`)
  builds the image, deploys `YujiStagingApi`, and checks `/api/health`. You can also run it
  from the Actions tab.
- **Logs:** CloudWatch log groups starting with `YujiStagingApi-ApiLogs` and
  `YujiStagingApi-StoriesCleanupLogs` (two weeks of history).
- **A shell in the running API:** ECS Exec is on:
  `aws ecs execute-command --cluster <ClusterName> --task <task id> --container api --interactive --command sh`.
- **Rolling back:** revert the PR. The revert's deploy puts the old code back. A
  migration that already ran stays applied, so a revert that needs the old schema needs
  a new migration.
- **Backups:** RDS keeps 1 day of automatic backups, the most the account's free plan
  allows. Staging holds real data, so take a manual snapshot before anything risky (a
  migration that drops or rewrites data, a data stack deploy, the day before a demo):
  `aws rds create-db-snapshot --db-instance-identifier <id> --db-snapshot-identifier yuji-staging-<what>-<date> --profile yuji`
  (the id is in the RDS console). Manual snapshots stay until you delete them.
- **Changing infrastructure:** edit `infra/lib/`, run `npm test -w infra`, then
  `npx cdk diff --profile yuji` from `infra/`. Changes to `YujiStagingApi` deploy on
  merge. Changes to `YujiStagingData` or `YujiCi` need a hand deploy after merging. Renaming a
  construct ID in the data stack replaces that resource (for example, a new empty
  database), so check the diff for `[-]` and `replace` before deploying.

## First-time setup

Done once per AWS account. Commands run from `infra/`.

The Yuji account (`345075859588`, us-east-2) is a project in AWS's new sign-up experience.
Team members don't have IAM users: the project owner invites you from
https://settings.aws.com, you sign in there with your own login, and you get the project's
`AccountFullAccessRole`. The project's spend limit, set in AWS Settings, pauses it when
reached.

1. **Sign in.** Sign in at https://settings.aws.com, open the Yuji project's console, then
   run `aws configure set region us-east-2 --profile yuji` and `aws login --profile yuji`,
   choosing that console session. Sessions last up to 12 hours; run `aws login` again after.
   Check with `aws sts get-caller-identity --profile yuji`.
2. **Account ID.** `yuji:account` in `infra/cdk.json` is the account ID. CDK refuses to
   deploy if your credentials are for a different account.
3. **Bootstrap CDK** (creates the bucket and roles CDK deploys with):
   `npx cdk bootstrap aws://345075859588/us-east-2 --profile yuji`
4. **Check the Postgres version** RDS offers, and update `POSTGRES_FULL_VERSION` in
   `infra/lib/config.ts` (and the docker-compose and CI images) if 18.6 isn't listed:
   `aws rds describe-db-engine-versions --engine postgres --query "DBEngineVersions[?starts_with(EngineVersion,'18')].EngineVersion" --profile yuji`
5. **Synth once and commit `infra/cdk.context.json`**, which caches the availability
   zone lookup so CI can synth without AWS credentials: `npx cdk synth --profile yuji`.
6. **Deploy the data and CI stacks:**
   `npx cdk deploy YujiStagingData YujiCi --profile yuji`.
   Then create a monthly cost budget with email alerts. We made ours ($40) from the
   **Explore AWS** widget on Console Home, which also earns a Free Tier credit. Without the
   credit, `npx cdk deploy YujiBudget -c yuji:budgetEmail=<email> --profile yuji` does the same.
7. **Fill in the Clerk secret.** In the Secrets Manager console, open `yuji/staging/clerk`,
   choose **Retrieve secret value → Edit**, and replace the three `replace-me` values with
   the Clerk **development** instance's keys (`CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`).
   Leave `CLERK_WEBHOOK_SIGNING_SECRET` for step 9.
   Do the same for `yuji/staging/geoapify`: replace `GEOAPIFY_API_KEY` with the key from
   [myprojects.geoapify.com](https://myprojects.geoapify.com) (#217 LOC-4, place search),
   and for `yuji/staging/google-places`: replace `GOOGLE_PLACES_API_KEY` with the server key
   from Google Cloud, restricted to Places API (New) (#261 LOC-6, points of interest).
   Added after the first deploy: on an existing environment, deploy `YujiStagingData` by
   hand and fill it in **before** merging the change that adds it, or CI's API deploy fails
   on the missing export.
8. **Deploy the API:** `npx cdk deploy YujiStagingApi --profile yuji`. The first deploy
   builds the image on your machine (Docker must be running) and creates the database
   tables. Note the `ApiUrl` output, then check `<ApiUrl>/api/health`.
9. **Clerk webhook.** In the Clerk dashboard (Webhooks → Add endpoint), add
   `<ApiUrl>/api/webhooks/clerk` with the `user.created`, `user.updated` and
   `user.deleted` events. Copy its signing secret into `CLERK_WEBHOOK_SIGNING_SECRET` in
   the Clerk secret, then restart the API so it reads the new value:
   `aws ecs update-service --cluster <ClusterName> --service <ServiceName> --force-new-deployment --profile yuji`.
10. **Let CI deploy.** GitHub OIDC would avoid a stored key, but the project's AWS-managed
    guardrails deny creating identity providers, so CI uses the `yuji-github-deploy` IAM user.
    In the IAM console, open **Users → yuji-github-deploy → Security credentials → Create
    access key** (use case: "Third-party service"). In the GitHub repo, Settings →
    Environments → **staging** (deployments limited to `main`), add the environment secrets
    `AWS_DEPLOY_ACCESS_KEY_ID` and `AWS_DEPLOY_SECRET_ACCESS_KEY`, or from a terminal:
    `gh secret set AWS_DEPLOY_ACCESS_KEY_ID --env staging` (it prompts for the value).
    Don't add them as repository secrets: those reach workflows on every branch, and this
    key can change anything in the account. Don't save the key anywhere else. Until the
    secrets are set, the Deploy API workflow skips itself.
11. **Point the app at it.** Set `EXPO_PUBLIC_API_URL` to the `ApiUrl` for the `preview`
    environment on expo.dev, and in your own `apps/mobile/.env` to try it locally.

## Secrets

| Secret | Keys | Filled by |
|---|---|---|
| `yuji/staging/database` | `host`, `port`, `dbname`, `username`, `password` | RDS, automatically |
| `yuji/staging/clerk` | `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET` | You, in the console (step 7 and 9) |

Running tasks read secrets when they start, so after changing a value, force a new
deployment (step 9's command). Don't put secret values in `infra/`, workflow files or
PRs.

### Sign in with Apple revocation (not set up yet)

When someone who signed in with Apple deletes their account, the app asks Apple for a
one-time code and the API uses it to revoke Yuji's Apple sign-in (#256 ACCT-6, Apple
guideline 5.1.1(v)). That needs the team's Sign in with Apple key, which only exists
once the Apple Developer account is active. Until the API has it, deleting still works
and the log says `Sign in with Apple not revoked for <id>: not-configured`.

To turn it on:
1. In Apple Developer, **Certificates, Identifiers & Profiles → Keys → +**: tick
   **Sign in with Apple**, configure it for the primary App ID `com.forgenu.yuji`, and
   download the `.p8` (Apple only lets you download it once). Note the **Key ID** and the
   **Team ID** (top right of the page).
2. Add a `yuji/staging/apple` secret with `APPLE_TEAM_ID`, `APPLE_SIGN_IN_KEY_ID` and
   `APPLE_SIGN_IN_PRIVATE_KEY` (the `.p8` file's whole text) to the data stack, the same
   way as `yuji/staging/geoapify` (`GEOAPIFY_SECRET_KEYS` in `infra/lib/config.ts`, the
   secret in `data-stack.ts`, the `ecs.Secret` mapping in `api-stack.ts`). Deploy
   `YujiStagingData` by hand and fill the values in the console **before** merging the
   API stack change, as in step 7.
3. Optional: `APPLE_CLIENT_ID` if the bundle ID ever changes (default `com.forgenu.yuji`).
4. Check it: sign up with Apple on a TestFlight build, delete the account, and the API
   log should say `Revoked Sign in with Apple for <id>`. Yuji then disappears from the
   phone's **Settings → your name → Sign in with Apple**.

### The CI access key

The `yuji-github-deploy` key is long-lived, so rotate it every few months and whenever
someone with admin access to the repo leaves: create a second key, update both `staging`
environment secrets, check that a deploy works, then deactivate and delete the old key in IAM. If it
leaks, deactivate it in IAM right away. All it can do is run CDK deploys, but a CDK deploy
can change anything in the account.

