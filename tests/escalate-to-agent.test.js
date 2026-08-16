/**
 * Suite 6: escalate_to_agent Tool Tests
 * 
 * Verifies escalation ticket creation and escalation_id generation.
 */

async function runSuite(assert, makeRequest) {
  console.log('\n[SUITE 6: escalate_to_agent Tool]');

  // Test 1: Successful escalation
  const escRes = await makeRequest('/webhook', 'POST', {
    message: {
      type: 'tool-calls',
      toolCalls: [
        {
          id: 'call_esc_1',
          type: 'function',
          function: {
            name: 'escalate_to_agent',
            arguments: {
              account_id: 'ACC_101',
              reason: 'Customer requested hardship assistance',
            },
          },
        },
      ],
    },
  });
  assert(
    escRes.status === 200 &&
      escRes.body.results[0].result.success === true &&
      typeof escRes.body.results[0].result.escalation_id === 'string',
    'escalate_to_agent returns success: true and escalation_id'
  );
}

module.exports = { runSuite };
