import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '15s', target: 10 }, // Ramp up to 10 virtual users
    { duration: '30s', target: 20 }, // Hold at 20 concurrent users
    { duration: '15s', target: 0 },  // Ramp down to 0
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],   // Less than 1% failed requests
    http_req_duration: ['p(95)<500'], // 95% of requests under 500ms
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:4000';

export default function () {
  // 1. Login (double-check route & seeded email/password match your backend)
  const loginPayload = JSON.stringify({
    email: 'adjuster@apexclaims.com',
    password: 'Password123!',
  });

  const loginRes = http.post(`${BASE_URL}/api/auth/login`, loginPayload, {
    headers: { 'Content-Type': 'application/json' },
  });

  check(loginRes, {
    'login status is 200': (r) => r.status === 200,
    'received auth token': (r) => r.json('token') !== undefined,
  });


  const token = loginRes.json('token');

  // 2. Fetch claims list as authenticated user
  if (token) {
    const claimsRes = http.get(`${BASE_URL}/api/claims`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    check(claimsRes, {
      'get claims status is 200': (r) => r.status === 200,
      'claims response < 400ms': (r) => r.timings.duration < 400,
    });
  }

  sleep(1);
}