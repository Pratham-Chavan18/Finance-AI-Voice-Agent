/**
 * Suite 1: Health & Routing Tests
 * 
 * Verifies core server availability and unknown-route handling.
 */

async function runSuite(assert, makeRequest) {
  console.log('\n[SUITE 1: Health & Routing]');

  // Test 1: Health endpoint returns OK
  const healthRes = await makeRequest('/health', 'GET');
  assert(
    healthRes.status === 200 && healthRes.body.status === 'ok',
    'GET /health returns HTTP 200 and status ok'
  );

  // Test 2: Unknown route returns 404
  const notFoundRes = await makeRequest('/unknown-route', 'GET');
  assert(
    notFoundRes.status === 404 && notFoundRes.body.error === 'Not Found',
    'GET /unknown-route returns HTTP 404'
  );
}

module.exports = { runSuite };
