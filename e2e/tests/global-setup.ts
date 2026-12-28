import { BASE_URL } from './helpers';

/** Fail early, with a useful message, when the app under test is not running. */
export default async function globalSetup() {
  const healthy = await fetch(`${BASE_URL}/health`).then((r) => r.ok, () => false);
  if (!healthy) {
    throw new Error(`No healthy app at ${BASE_URL}. Start one with DISABLE_RATE_LIMIT=true npm run dev, then ./scripts/manage.sh seed`);
  }
}
