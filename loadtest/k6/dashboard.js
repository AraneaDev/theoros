/**
 * k6 load test: Dashboard stats endpoints.
 *
 * Usage: k6 run loadtest/k6/dashboard.js --env TOKEN=your-jwt --env PROJECT_ID=uuid --env BASE_URL=http://localhost:9000
 */
import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:9000';
const API_URL = `${BASE_URL}/api/v1`;
const TOKEN = __ENV.TOKEN || '';
const PROJECT_ID = __ENV.PROJECT_ID || '';

export const options = {
  stages: [
    { duration: '20s', target: 5 },
    { duration: '1m', target: 20 },
    { duration: '2m', target: 20 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate<0.05'],
  },
};

const headers = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${TOKEN}`,
};

export default function () {
  group('Overview Stats', () => {
    const res = http.get(`${API_URL}/stats/${PROJECT_ID}`, { headers });
    check(res, {
      'overview status 200': (r) => r.status === 200,
      'overview has total': (r) => {
        try { return JSON.parse(r.body).total !== undefined; }
        catch { return false; }
      },
    });
  });

  sleep(1);

  group('Pages', () => {
    const res = http.get(`${API_URL}/stats/${PROJECT_ID}/pages?limit=20`, { headers });
    check(res, {
      'pages status 200': (r) => r.status === 200,
    });
  });

  sleep(0.5);

  group('Sessions', () => {
    const res = http.get(`${API_URL}/stats/${PROJECT_ID}/sessions?limit=15`, { headers });
    check(res, {
      'sessions status 200': (r) => r.status === 200,
    });
  });

  sleep(0.5);

  group('Performance', () => {
    const res = http.get(`${API_URL}/stats/${PROJECT_ID}/performance`, { headers });
    check(res, {
      'performance status 200': (r) => r.status === 200,
    });
  });

  sleep(0.5);

  group('Errors', () => {
    const res = http.get(`${API_URL}/stats/${PROJECT_ID}/errors`, { headers });
    check(res, {
      'errors status 200': (r) => r.status === 200,
    });
  });

  sleep(0.5);

  group('Engagement', () => {
    const res = http.get(`${API_URL}/stats/${PROJECT_ID}/engagement`, { headers });
    check(res, {
      'engagement status 200': (r) => r.status === 200,
    });
  });

  sleep(randomIntBetween(1, 3));
}
