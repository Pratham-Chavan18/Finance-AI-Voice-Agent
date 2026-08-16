/**
 * Suite 2: Webhook Protocol & Validation Tests
 * 
 * Verifies webhook payload handling, CORS preflight, stringified argument
 * parsing, and direct tool test payload support.
 */

async function runSuite(assert, makeRequest) {
  console.log('\n[SUITE 2: Webhook Protocol & Validation]');

  // Test 1: Empty payload returns 400
  const malformedRes = await makeRequest('/webhook', 'POST', {});
  assert(
    malformedRes.status === 400 && malformedRes.body.error === 'Bad Request',
    'POST /webhook without tool calls returns HTTP 400'
  );

  // Test 2: CORS preflight handling
  const preflightRes = await makeRequest('/webhook', 'OPTIONS');
  assert(
    preflightRes.status === 204,
    'OPTIONS /webhook returns HTTP 204 for CORS preflight handling'
  );

  // Test 3: Stringified arguments parsing
  const stringifiedArgsRes = await makeRequest('/webhook', 'POST', {
    message: {
      toolCalls: [
        {
          id: 'call_str_1',
          function: {
            name: 'verify_customer',
            arguments: JSON.stringify({ account_id: 'ACC_999', verification_code: '1234' }),
          },
        },
      ],
    },
  });
  assert(
    stringifiedArgsRes.status === 200 &&
      stringifiedArgsRes.body.results[0].result.verified === true,
    'Webhook properly parses stringified tool arguments'
  );

  // Test 4: Direct tool test payload
  const directToolRes = await makeRequest('/webhook', 'POST', {
    channel: 'SMS',
    account_id: 'ACC_101',
  });
  assert(
    directToolRes.status === 200 &&
      directToolRes.body &&
      Array.isArray(directToolRes.body.results) &&
      directToolRes.body.results[0].result.success === true &&
      directToolRes.body.results[0].result.channel === 'SMS' &&
      typeof directToolRes.body.results[0].result.payment_link === 'string' &&
      directToolRes.body.results[0].result.payment_link.includes('/payment/'),
    'Direct send_payment_link test payload returns HTTP 200 with dynamic payment_link'
  );
}

module.exports = { runSuite };
