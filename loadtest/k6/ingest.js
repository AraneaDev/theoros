/**
 * k6 load test: SDK event ingestion (primary load path).
 *
 * Usage: k6 run loadtest/k6/ingest.js --env API_KEY=your-api-key --env BASE_URL=http://localhost:9000
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { randomString, randomIntBetween } from 'https://jslib.k6.io/k6-utils/1.4.0/index.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:9000';
const API_KEY = __ENV.API_KEY || 'test-api-key';

export const options = {
  stages: [
    { duration: '30s', target: 10 },   // Ramp up to 10 VUs
    { duration: '1m', target: 50 },    // Ramp to 50 VUs
    { duration: '2m', target: 50 },    // Sustained load
    { duration: '30s', target: 100 },  // Spike
    { duration: '30s', target: 50 },   // Recovery
    { duration: '30s', target: 0 },    // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const EVENT_TYPES = ['pageview', 'click', 'scroll', 'form', 'context'];
const PAGES = ['/', '/about', '/pricing', '/docs', '/blog', '/contact', '/signup', '/login'];

function generateEvent() {
  const eventType = EVENT_TYPES[randomIntBetween(0, EVENT_TYPES.length - 1)];
  const sessionId = `session-${randomString(8)}`;
  const url = `https://example.com${PAGES[randomIntBetween(0, PAGES.length - 1)]}`;

  const base = {
    event_type: eventType,
    session_id: sessionId,
    payload: { url },
    timestamp: new Date().toISOString(),
  };

  switch (eventType) {
    case 'click':
      base.payload.tagName = 'button';
      base.payload.text = 'Click Me';
      base.payload.x = randomIntBetween(0, 1200);
      base.payload.y = randomIntBetween(0, 800);
      base.element_selector = 'button.primary';
      break;
    case 'scroll':
      base.payload.depth = randomIntBetween(10, 100);
      break;
    case 'form':
      base.payload.form_name = 'signup';
      base.payload.action = Math.random() > 0.5 ? 'start' : 'submit';
      break;
    case 'context':
      base.payload.referrer = 'https://google.com';
      base.payload.viewport = '1920x1080';
      base.payload.userAgent = 'k6-loadtest';
      break;
  }

  return base;
}

export default function () {
  // Single event ingest
  const event = generateEvent();
  const singleRes = http.post(
    `${BASE_URL}/ingest`,
    JSON.stringify(event),
    {
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': API_KEY,
      },
    }
  );

  check(singleRes, {
    'single ingest status is 200': (r) => r.status === 200,
    'single ingest response is ok': (r) => {
      try {
        return JSON.parse(r.body).status === 'ok';
      } catch { return false; }
    },
  });

  sleep(0.1);

  // Batch ingest (3-10 events)
  const batchSize = randomIntBetween(3, 10);
  const batch = [];
  for (let i = 0; i < batchSize; i++) {
    batch.push(generateEvent());
  }

  const batchRes = http.post(
    `${BASE_URL}/ingest`,
    JSON.stringify(batch),
    {
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': API_KEY,
      },
    }
  );

  check(batchRes, {
    'batch ingest status is 200': (r) => r.status === 200,
  });

  sleep(randomIntBetween(1, 3) / 10);
}
