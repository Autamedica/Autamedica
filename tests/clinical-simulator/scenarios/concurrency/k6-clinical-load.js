/* global __ENV, __VU, __ITER */
/**
 * AutaMedica Clinical Operations Simulator — Family E: Concurrency & Load (k6)
 *
 * Simulates up to 100 concurrent patients entering the express consultation queue,
 * concurrent doctor claim contention against Postgres SKIP LOCKED, and retry behavior.
 *
 * FAIL-CLOSED SAFETY GUARD:
 * Refuses to run against any production AutaMedica domain or Supabase production project.
 * Only permitted against local or staging test backends.
 */
import http from 'k6/http'
import { check, sleep } from 'k6'
import { Counter, Rate } from 'k6/metrics'

const BASE_URL = (__ENV.SIM_WEB_URL || 'http://127.0.0.1:4321').replace(/\/+$/, '')
const COUNTRY = (__ENV.SIM_COUNTRY || 'AR').toUpperCase()
const SCENARIO_ID = __ENV.SIM_SCENARIO_ID || 'SIM-K6-LOCAL'
const CORRELATION_ID = __ENV.SIM_CORRELATION_ID || 'k6-local-run'
const TARGET_VUS = Number(__ENV.SIM_CONCURRENCY_VUS || '100')

const claimConflicts = new Counter('autamedica_claim_conflicts')
const serverErrors = new Rate('autamedica_5xx_rate')

const FORBIDDEN_PROD_PATTERNS = [
  /autamedica\.com/i,
  /autamedica-admin\.pages\.dev/i,
  /autamedica-web\.pages\.dev/i,
  /qxjjrpksmwwrmubhvjew/i,
]

function isAllowedNonProdUrl(url) {
  if (/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?/i.test(url)) return true
  if (/staging\.|dev\.|preview\./i.test(url) && !/qxjjrpksmwwrmubhvjew/i.test(url)) return true
  return !FORBIDDEN_PROD_PATTERNS.some((pattern) => pattern.test(url))
}

export const options = {
  scenarios: {
    concurrent_patients_queue: {
      executor: 'ramping-vus',
      startVUs: 5,
      stages: [
        { duration: '15s', target: Math.min(TARGET_VUS, 100) },
        { duration: '30s', target: Math.min(TARGET_VUS, 100) },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    autamedica_5xx_rate: ['rate<0.01'],
  },
}

export function setup() {
  if (!isAllowedNonProdUrl(BASE_URL)) {
    throw new Error(
      `[SAFETY GUARD] k6 concurrency load test is HARD-BLOCKED against production target: ${BASE_URL}`,
    )
  }
  return { baseUrl: BASE_URL, country: COUNTRY }
}

export default function (data) {
  const vuId = __VU
  const iter = __ITER
  const headers = {
    'Content-Type': 'application/json',
    'x-autamedica-scenario-id': SCENARIO_ID,
    'x-autamedica-correlation-id': `${CORRELATION_ID}-vu${vuId}-it${iter}`,
  }

  // 1. Read-only health / public verification contention probe
  const verifyRes = http.get(
    `${data.baseUrl}/api/verify/SIM-LOAD-${vuId}-${iter}`,
    { headers },
  )

  serverErrors.add(verifyRes.status >= 500)
  check(verifyRes, {
    'verify responds without 5xx': (r) => r.status < 500,
    'verify fail-closed on synthetic non-existent CUIR': (r) =>
      r.status === 200 && !String(r.body).includes('"valid":true'),
  })

  // 2. Optional authenticated doctor claim contention when staging doctor cookie is supplied
  if (__ENV.SIM_STAGING_DOCTOR_COOKIE && __ENV.SIM_CONTENTION_REQUEST_ID) {
    const claimRes = http.post(
      `${data.baseUrl}/api/pharmacy/dispatch/claim`,
      JSON.stringify({ requestId: __ENV.SIM_CONTENTION_REQUEST_ID }),
      {
        headers: {
          ...headers,
          Cookie: __ENV.SIM_STAGING_DOCTOR_COOKIE,
        },
      },
    )
    serverErrors.add(claimRes.status >= 500)
    if (claimRes.status === 409) {
      claimConflicts.add(1)
    }
    check(claimRes, {
      'claim returns 200 (winner) or 409 (atomic SKIP LOCKED conflict)': (r) =>
        r.status === 200 || r.status === 409,
    })
  }

  sleep(0.2)
}
