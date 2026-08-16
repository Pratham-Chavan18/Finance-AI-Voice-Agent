/**
 * Shared Test Infrastructure for Kapture Finance "Maya" Mock Server
 * 
 * Provides:
 * - Server lifecycle management (start/stop)
 * - HTTP request helper (makeRequest)
 * - Assertion utility with pass/fail tracking
 * - Test result aggregation
 */

const http = require('http');
const app = require('../mock-server/server');

const PORT = 3999;
const BASE_URL = `http://127.0.0.1:${PORT}`;

// Ensure mock environment variables for Razorpay testing if not present
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_dummykey123';
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'QQ1zYu5kDU23P6mm5dkrLBTn';

let server = null;
let passed = 0;
let failed = 0;

/**
 * Starts the Express app on the test port.
 * @returns {Promise<void>}
 */
function startServer() {
  return new Promise((resolve) => {
    server = app.listen(PORT, () => {
      resolve();
    });
  });
}

/**
 * Stops the test server gracefully.
 */
function stopServer() {
  if (server) {
    server.close();
    server = null;
  }
}

/**
 * Makes an HTTP request to the test server.
 * @param {string} path - URL path (e.g. '/health')
 * @param {string} method - HTTP method (GET, POST, OPTIONS, etc.)
 * @param {object|null} body - JSON body to send (POST only)
 * @returns {Promise<{status: number, body?: object, raw?: string}>}
 */
function makeRequest(path, method, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          // Auto-parse stringified result fields in webhook responses
          // The server stringifies tool results for Vapi compatibility
          if (parsed.results && Array.isArray(parsed.results)) {
            for (const r of parsed.results) {
              if (typeof r.result === 'string') {
                try {
                  r.result = JSON.parse(r.result);
                } catch (_) {
                  // Keep as string if not valid JSON
                }
              }
            }
          }
          resolve({ status: res.statusCode, body: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

/**
 * Assertion helper with console output and pass/fail tracking.
 * @param {boolean} condition - The condition to assert
 * @param {string} message - Description of the assertion
 */
function assert(condition, message) {
  if (condition) {
    console.log(`  ✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
  }
}

/**
 * Returns the current pass/fail counts.
 * @returns {{ passed: number, failed: number }}
 */
function getResults() {
  return { passed, failed };
}

/**
 * Resets the pass/fail counters.
 */
function resetResults() {
  passed = 0;
  failed = 0;
}

module.exports = {
  startServer,
  stopServer,
  makeRequest,
  assert,
  getResults,
  resetResults,
};
