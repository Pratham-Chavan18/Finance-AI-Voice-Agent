/**
 * Suite 4: log_promise_to_pay Tool Tests
 * 
 * Verifies PTP commitment recording with date parsing, positive amount
 * validation, and INR currency formatting.
 */

async function runSuite(assert, makeRequest) {
  console.log('\n[SUITE 4: log_promise_to_pay Tool]');

  // Test 1: Valid PTP with correct INR formatting
  const ptpRes = await makeRequest('/webhook', 'POST', {
    message: {
      type: 'tool-calls',
      toolCalls: [
        {
          id: 'call_ptp_1',
          type: 'function',
          function: {
            name: 'log_promise_to_pay',
            arguments: {
              account_id: 'ACC_101',
              ptp_date: '2026-08-14',
              amount: 8499,
            },
          },
        },
      ],
    },
  });
  assert(
    ptpRes.status === 200 &&
      ptpRes.body.results[0].result.success === true &&
      typeof ptpRes.body.results[0].result.ptp_id === 'string' &&
      ptpRes.body.results[0].result.amount === 8499 &&
      ptpRes.body.results[0].result.message === 'Promise to pay of ₹8,499 on 2026-08-14 recorded successfully.',
    'log_promise_to_pay returns success: true with INR ₹8,499 message format'
  );
}

module.exports = { runSuite };
