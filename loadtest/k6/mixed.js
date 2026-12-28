/**
 * k6 load test: Mixed realistic traffic pattern.
 *
 * Simulates concurrent SDK ingestion + dashboard usage.
 *
 * Usage: k6 run loadtest/k6/mixed.js --env TOKEN=jwt --env API_KEY=key --env PROJECT_ID=uuid --env BASE_URL=http://localhost:9000
 */
import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { randomString, randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:9000';
const API_URL = `${BASE_URL}/api/v1`;
const TOKEN = __ENV.TOKEN || '';
const API_KEY = __ENV.API_KEY || '';
const PROJECT_ID = __ENV.PROJECT_ID || '';

export const options = {
  scenarios: {
    sdk_ingest: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '2m', target: 50 },
        { duration: '30s', target: 100 },
        { duration: '1m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      exec: 'ingestScenario',
    },
    dashboard_users: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 2 },
        { duration: '3m', target: 10 },
        { duration: '30s', target: 0 },
      ],
      exec: 'dashboardScenario',
    },
  },
  thresholds: {
    'http_req_duration{scenario:sdk_ingest}': ['p(95)<500'],
    'http_req_duration{scenario:dashboard_users}': ['p(95)<3000'],
    http_req_failed: ['rate<0.02'],
  },
};

const PAGES = ['/', '/about', '/pricing', '/docs', '/blog', '/contact'];

export function ingestScenario() {
  const event = {
    event_type: 'pageview',
    session_id: `k6-${randomString(8)}`,
    payload: {
      url: `https://example.com${PAGES[randomIntBetween(0, PAGES.length - 1)]}`,
    },
    timestamp: new Date().toISOString(),
  };

  const res = http.post(`${BASE_URL}/ingest`, JSON.stringify(event), {
    headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY },
  });

  check(res, { 'ingest ok': (r) => r.status === 200 });
  sleep(randomIntBetween(1, 5) / 10);
}

export function dashboardScenario() {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${TOKEN}`,
  };

  group('Dashboard Load', () => {
    // Overview stats (the heaviest query — 19 parallel DB calls)
    const overview = http.get(`${API_URL}/stats/${PROJECT_ID}`, { headers });
    check(overview, { 'overview ok': (r) => r.status === 200 });
    sleep(2);

    // Pages tab
    const pages = http.get(`${API_URL}/stats/${PROJECT_ID}/pages?limit=20`, { headers });
    check(pages, { 'pages ok': (r) => r.status === 200 });
    sleep(1);

    // Sessions tab
    const sessions = http.get(`${API_URL}/stats/${PROJECT_ID}/sessions?limit=15`, { headers });
    check(sessions, { 'sessions ok': (r) => r.status === 200 });
    sleep(3);
  });
}
