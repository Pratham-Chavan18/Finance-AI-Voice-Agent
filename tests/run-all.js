/**
 * Test Runner — Kapture Finance "Maya" Mock Server
 * 
 * Orchestrates all test suites in sequence:
 *   1. Health & Routing
 *   2. Webhook Protocol & Validation
 *   3. verify_customer Tool
 *   4. log_promise_to_pay Tool
 *   5. send_payment_link Tool
 *   6. escalate_to_agent Tool
 *   7. mark_disposition Tool
 *   8. Payment Flow & Razorpay Test Mode
 * 
 * Usage:
 *   node tests/run-all.js
 */

const { startServer, stopServer, makeRequest, assert, getResults } = require('./setup');

// Import all test suites
const healthRouting = require('./health-routing.test');
const webhookProtocol = require('./webhook-protocol.test');
const verifyCustomer = require('./verify-customer.test');
const logPromiseToPay = require('./log-promise-to-pay.test');
const sendPaymentLink = require('./send-payment-link.test');
const escalateToAgent = require('./escalate-to-agent.test');
const markDisposition = require('./mark-disposition.test');
const paymentFlow = require('./payment-flow.test');

async function runAllTests() {
  console.log('====================================================');
  console.log(' Kapture Finance "Maya" Mock Server Test Suite');
  console.log('====================================================');

  try {
    await startServer();

    // Execute all suites in order
    await healthRouting.runSuite(assert, makeRequest);
    await webhookProtocol.runSuite(assert, makeRequest);
    await verifyCustomer.runSuite(assert, makeRequest);
    await logPromiseToPay.runSuite(assert, makeRequest);
    await sendPaymentLink.runSuite(assert, makeRequest);
    await escalateToAgent.runSuite(assert, makeRequest);
    await markDisposition.runSuite(assert, makeRequest);
    await paymentFlow.runSuite(assert, makeRequest);

    const { passed, failed } = getResults();

    console.log(`\n----------------------------------------------------`);
    console.log(`Test Results Summary: ${passed} passed, ${failed} failed`);
    console.log(`----------------------------------------------------\n`);

    if (failed > 0) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Test execution failed with error:', err);
    process.exitCode = 1;
  } finally {
    stopServer();
  }
}

runAllTests();
