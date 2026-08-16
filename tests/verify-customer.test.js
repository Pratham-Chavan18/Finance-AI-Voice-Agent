/**
 * Suite 3: verify_customer Tool Tests
 * 
 * Verifies customer identity authentication behavior including:
 * - Valid verification codes (1234, 1995)
 * - Invalid verification codes
 * - No debt/balance information leakage
 */

async function runSuite(assert, makeRequest) {
  console.log('\n[SUITE 3: verify_customer Tool]');

  // Test 1: Valid code 1234 — verified without debt info exposure
  const verifyRes1 = await makeRequest('/webhook', 'POST', {
    message: {
      type: 'tool-calls',
      toolCalls: [
        {
          id: 'call_verify_1',
          type: 'function',
          function: {
            name: 'verify_customer',
            arguments: { account_id: 'ACC_101', verification_code: '1234' },
          },
        },
      ],
    },
  });
  assert(
    verifyRes1.status === 200 &&
      verifyRes1.body.results &&
      verifyRes1.body.results[0].toolCallId === 'call_verify_1' &&
      verifyRes1.body.results[0].result.verified === true &&
      verifyRes1.body.results[0].result.debt === undefined &&
      verifyRes1.body.results[0].result.balance === undefined,
    'verify_customer returns verified: true for 1234 without exposing debt info'
  );

  // Test 2: Valid alternative code 1995
  const verifyRes2 = await makeRequest('/webhook', 'POST', {
    message: {
      type: 'tool-calls',
      toolCalls: [
        {
          id: 'call_verify_2',
          type: 'function',
          function: {
            name: 'verify_customer',
            arguments: { account_id: 'ACC_102', verification_code: 1995 },
          },
        },
      ],
    },
  });
  assert(
    verifyRes2.status === 200 &&
      verifyRes2.body.results[0].result.verified === true,
    'verify_customer returns verified: true for 1995'
  );

  // Test 3: Invalid code 9999
  const verifyRes3 = await makeRequest('/webhook', 'POST', {
    message: {
      type: 'tool-calls',
      toolCalls: [
        {
          id: 'call_verify_3',
          type: 'function',
          function: {
            name: 'verify_customer',
            arguments: { account_id: 'ACC_103', verification_code: '9999' },
          },
        },
      ],
    },
  });
  assert(
    verifyRes3.status === 200 &&
      verifyRes3.body.results[0].result.verified === false,
    'verify_customer returns verified: false for invalid code'
  );
}

module.exports = { runSuite };
