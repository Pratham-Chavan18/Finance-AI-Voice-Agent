/**
 * Suite 7: mark_disposition Tool Tests
 * 
 * Validates all 7 disposition status codes and timestamp generation:
 * PTP_AGREED, ALREADY_PAID, DISPUTED, HARDSHIP_ESCALATED,
 * WRONG_PERSON, DO_NOT_CALL, NO_RESPONSE
 */

async function runSuite(assert, makeRequest) {
  console.log('\n[SUITE 7: mark_disposition Tool]');

  const dispositions = [
    'PTP_AGREED',
    'ALREADY_PAID',
    'DISPUTED',
    'HARDSHIP_ESCALATED',
    'WRONG_PERSON',
    'DO_NOT_CALL',
    'NO_RESPONSE',
  ];

  for (const status of dispositions) {
    const dispRes = await makeRequest('/webhook', 'POST', {
      message: {
        type: 'tool-calls',
        toolCalls: [
          {
            id: `call_disp_${status}`,
            type: 'function',
            function: {
              name: 'mark_disposition',
              arguments: {
                account_id: 'ACC_101',
                status,
                notes: `Test disposition for ${status}`,
              },
            },
          },
        ],
      },
    });
    assert(
      dispRes.status === 200 &&
        dispRes.body.results[0].result.success === true &&
        dispRes.body.results[0].result.status === status &&
        typeof dispRes.body.results[0].result.timestamp === 'string',
      `mark_disposition supports status ${status} and returns timestamp`
    );
  }
}

module.exports = { runSuite };
