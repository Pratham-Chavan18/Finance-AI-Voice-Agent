/**
 * Suite 5: send_payment_link Tool Tests
 * 
 * Verifies payment link generation across all supported channels
 * (SMS, WhatsApp, BOTH) and validates dynamic URL generation.
 */

async function runSuite(assert, makeRequest) {
  console.log('\n[SUITE 5: send_payment_link Tool]');

  // Tests 1-3: All channel types
  for (const channel of ['SMS', 'WhatsApp', 'BOTH']) {
    const linkRes = await makeRequest('/webhook', 'POST', {
      message: {
        type: 'tool-calls',
        toolCalls: [
          {
            id: `call_link_${channel}`,
            type: 'function',
            function: {
              name: 'send_payment_link',
              arguments: { account_id: 'ACC_101', channel },
            },
          },
        ],
      },
    });
    assert(
      linkRes.status === 200 &&
        linkRes.body.results[0].result.success === true &&
        typeof linkRes.body.results[0].result.payment_link === 'string',
      `send_payment_link supports channel ${channel}`
    );
  }

  // Test 4: Dynamic payment link URL validation
  const linkToolRes = await makeRequest('/webhook', 'POST', {
    message: {
      toolCalls: [
        {
          id: 'call_link_e2e',
          function: {
            name: 'send_payment_link',
            arguments: { account_id: 'ACC_88392', channel: 'SMS' },
          },
        },
      ],
    },
  });
  const generatedPayment = linkToolRes.body.results[0].result;
  assert(
    linkToolRes.status === 200 &&
      generatedPayment.success === true &&
      typeof generatedPayment.payment_id === 'string' &&
      generatedPayment.payment_id.startsWith('DEMO-') &&
      typeof generatedPayment.payment_link === 'string' &&
      generatedPayment.payment_link.includes(`/payment/${generatedPayment.payment_id}`),
    'send_payment_link generates dynamic payment link pointing to /payment/:paymentId'
  );
}

module.exports = { runSuite };
