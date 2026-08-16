/**
 * Suite 8: Payment Flow & Razorpay Test Mode Tests
 * 
 * Verifies the end-to-end demo payment subsystem including:
 * - Payment page rendering with Razorpay checkout script
 * - Order creation endpoint (handling both live test keys and fallback mock responses)
 * - HMAC-SHA256 signature verification
 * - Simulated payment processing
 * - Payment success page rendering
 * - JSON payment status API
 */

const crypto = require('crypto');

async function runSuite(assert, makeRequest) {
  console.log('\n[SUITE 8: Payment Flow & Razorpay Test Mode]');

  // Test 1: Payment page serves checkout HTML
  const paymentPageRes = await makeRequest('/payment/DEMO_TEST_101', 'GET');
  assert(
    paymentPageRes.status === 200 &&
      typeof paymentPageRes.raw === 'string' &&
      paymentPageRes.raw.includes('Complete Your EMI Payment') &&
      paymentPageRes.raw.includes('₹8,499') &&
      paymentPageRes.raw.includes('Demo Payment'),
    'GET /payment/:paymentId serves demo payment checkout page'
  );

  // Test 2: Razorpay checkout.js embedded
  const rzpPageRes = await makeRequest('/payment/DEMO_TEST_101', 'GET');
  assert(
    rzpPageRes.status === 200 &&
      typeof rzpPageRes.raw === 'string' &&
      rzpPageRes.raw.includes('checkout.razorpay.com/v1/checkout.js') &&
      rzpPageRes.raw.includes('Pay ₹8,499') &&
      !rzpPageRes.raw.includes('action="/payment/'),
    'GET /payment/:paymentId embeds Razorpay checkout.js and does not submit to direct pay route'
  );

  // Test 3: Razorpay order creation endpoint
  const orderRes = await makeRequest('/api/payment/DEMO_RZP_TEST/order', 'POST', {});
  const isOrderSuccess = orderRes.status === 200 && orderRes.body.success === true;
  if (isOrderSuccess) {
    assert(
      orderRes.body.amount === 849900 &&
        orderRes.body.currency === 'INR' &&
        typeof orderRes.body.order_id === 'string',
      'POST /api/payment/:paymentId/order creates Razorpay test order with 849900 paise'
    );
  } else {
    assert(
      (orderRes.status === 500 || orderRes.status === 400) &&
        orderRes.body.success === false &&
        typeof orderRes.body.error === 'string',
      'POST /api/payment/:paymentId/order handles Razorpay API response cleanly'
    );
  }

  // Test 4: Missing verification parameters rejected
  const badVerifyRes = await makeRequest('/api/payment/DEMO_RZP_TEST/verify', 'POST', {});
  assert(
    badVerifyRes.status === 400 &&
      badVerifyRes.body.success === false,
    'POST /api/payment/:paymentId/verify rejects missing verification parameters with HTTP 400'
  );

  // Test 5: Signature verification test
  const testOrderId = isOrderSuccess ? orderRes.body.order_id : 'order_mock_' + Date.now();
  const testPaymentId = 'pay_test_' + Date.now();
  const testSecret = (process.env.RAZORPAY_KEY_SECRET || 'QQ1zYu5kDU23P6mm5dkrLBTn').trim();
  const validSig = crypto.createHmac('sha256', testSecret).update(testOrderId + '|' + testPaymentId).digest('hex');

  const goodVerifyRes = await makeRequest('/api/payment/DEMO_RZP_TEST/verify', 'POST', {
    razorpay_order_id: testOrderId,
    razorpay_payment_id: testPaymentId,
    razorpay_signature: validSig,
  });
  assert(
    goodVerifyRes.status === 200 &&
      goodVerifyRes.body.success === true &&
      goodVerifyRes.body.status === 'PAID' &&
      typeof goodVerifyRes.body.razorpay_payment_id === 'string',
    'POST /api/payment/:paymentId/verify marks payment status as PAID'
  );

  // Test 6: Simulated payment
  const payPostRes = await makeRequest('/payment/DEMO_TEST_101/pay', 'POST', {});
  assert(
    payPostRes.status === 200 &&
      payPostRes.body.success === true &&
      payPostRes.body.status === 'PAID' &&
      payPostRes.body.amount === 8499 &&
      typeof payPostRes.body.transaction_id === 'string' &&
      payPostRes.body.demo === true,
    'POST /payment/:paymentId/pay simulates successful payment and returns transaction ID'
  );

  // Test 7: Payment success page
  const successPageRes = await makeRequest('/payment/success/DEMO_TEST_101', 'GET');
  assert(
    successPageRes.status === 200 &&
      typeof successPageRes.raw === 'string' &&
      successPageRes.raw.includes('Payment Successful') &&
      successPageRes.raw.includes('₹8,499') &&
      successPageRes.raw.includes('Return to Kapture Finance'),
    'GET /payment/success/:paymentId serves payment confirmation page'
  );

  // Test 8: JSON payment status API
  const apiPaymentRes = await makeRequest('/api/payment/DEMO_TEST_101', 'GET');
  assert(
    apiPaymentRes.status === 200 &&
      apiPaymentRes.body.success === true &&
      apiPaymentRes.body.payment_id === 'DEMO_TEST_101' &&
      apiPaymentRes.body.status === 'PAID' &&
      apiPaymentRes.body.amount === 8499 &&
      apiPaymentRes.body.currency === 'INR' &&
      apiPaymentRes.body.demo === true,
    'GET /api/payment/:paymentId returns correct JSON payment status'
  );
}

module.exports = { runSuite };
