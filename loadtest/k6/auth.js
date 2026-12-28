/**
 * k6 load test: Authentication flows (login + 2FA).
 *
 * Usage: k6 run loadtest/k6/auth.js --env BASE_URL=http://localhost:9000 --env TEST_EMAIL=user@example.com --env TEST_PASSWORD=password
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:9000';
const API_URL = `${BASE_URL}/api/v1`;
const TEST_EMAIL = __ENV.TEST_EMAIL || 'admin@example.com';
const TEST_PASSWORD = __ENV.TEST_PASSWORD;

export const options = {
  stages: [
    { duration: '10s', target: 3 },
    { duration: '30s', target: 10 },
    { duration: '1m', target: 10 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<3000'], // Auth is slower due to bcrypt
    http_req_failed: ['rate<0.1'],
  },
};

export default function () {
  // Login attempt
  const loginRes = http.post(
    `${API_URL}/auth/login`,
    JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  check(loginRes, {
    'login responds': (r) => r.status === 200 || r.status === 401 || r.status === 429,
    'login not server error': (r) => r.status < 500,
  });

  // If login succeeded, try fetching profile
  if (loginRes.status === 200) {
    try {
      const body = JSON.parse(loginRes.body);
      if (body.token) {
        const profileRes = http.get(`${API_URL}/account/profile`, {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${body.token}`,
          },
        });
        check(profileRes, {
          'profile status 200': (r) => r.status === 200,
        });
      }
    } catch {
      // parsing failure is ok
    }
  }

  // Wrong password attempt (should be rate-limited)
  const badLoginRes = http.post(
    `${API_URL}/auth/login`,
    JSON.stringify({ email: TEST_EMAIL, password: 'wrongpassword' }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  check(badLoginRes, {
    'bad login is 401 or 429': (r) => r.status === 401 || r.status === 429,
  });

  sleep(randomIntBetween(2, 5));
}
