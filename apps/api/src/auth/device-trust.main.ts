import {
  DEVICE_TRUST_USAGE,
  parseDeviceTrustArgs,
  runDeviceTrust,
} from './device-trust';

// Device Trust for one user (#234 REL-4, docs/release-process.md). Locally,
// with the Clerk development instance's secret key in apps/api/.env:
//   npm run device-trust:dev -w apps/api -- <user id | email> <on | off | show>
// In AWS, from a shell in the API task (ECS Exec):
//   node dist/src/auth/device-trust.main.js <user id | email> <on | off | show>
async function run() {
  const command = parseDeviceTrustArgs(process.argv.slice(2));
  if (!command) {
    console.error(DEVICE_TRUST_USAGE);
    process.exitCode = 1;
    return;
  }
  const secretKey = process.env['CLERK_SECRET_KEY'];
  if (!secretKey) throw new Error('CLERK_SECRET_KEY is not set');

  const { id, bypass } = await runDeviceTrust(command, secretKey);
  console.log(
    `${id}: ${bypass ? 'skips Device Trust' : 'gets the new-device email code'}`,
  );
}

run().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
