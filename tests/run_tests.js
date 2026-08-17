/**
 * Automated Test Runner for Kapture Finance "Maya" Mock Server
 * Loads and executes test scenarios defined in tests/test_cases.json
 */

const http = require('http');
const path = require('path');
const fs = require('fs');
const app = require('../mock-server/server');

const PORT = 3999;
const BASE_URL = `http://127.0.0.1:${PORT}`;

// Ensure fallback Razorpay keys for testing
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_dummykey123';
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'QQ1zYu5kDU23P6mm5dkrLBTn';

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
          if (parsed.results && Array.isArray(parsed.results)) {
            for (const r of parsed.results) {
              if (typeof r.result === 'string') {
                try {
                  r.result = JSON.parse(r.result);
                } catch (_) {}
              }
            }
          }
          resolve({ status: res.statusCode, body: parsed, raw: data });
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

async function executeTestSuite() {
  console.log('====================================================');
  console.log(' Kapture Finance "Maya" Mock Server Test Runner');
  console.log(' Loading test matrix from: tests/test_cases.json');
  console.log('====================================================\n');

  const testCasesPath = path.join(__dirname, 'test_cases.json');
  const spec = JSON.parse(fs.readFileSync(testCasesPath, 'utf8'));

  let server = app.listen(PORT);
  let passed = 0;
  let failed = 0;

  try {
    for (const suite of spec.test_suites) {
      console.log(`[${suite.suite_id}: ${suite.name}]`);

      for (const tc of suite.test_cases) {
        try {
          let reqPath = tc.endpoint;
          let method = 'GET';

          if (reqPath.startsWith('POST ')) {
            method = 'POST';
            reqPath = reqPath.replace('POST ', '');
          } else if (reqPath.startsWith('GET ')) {
            method = 'GET';
            reqPath = reqPath.replace('GET ', '');
          } else if (reqPath.startsWith('OPTIONS ')) {
            method = 'OPTIONS';
            reqPath = reqPath.replace('OPTIONS ', '');
          }

          let payload = tc.input || {};
          if (tc.tool) {
            payload = {
              message: {
                toolCalls: [
                  {
                    id: `call_${tc.id}`,
                    function: {
                      name: tc.tool,
                      arguments: tc.input,
                    },
                  },
                ],
              },
            };
          }

          const res = await makeRequest(reqPath, method, method === 'POST' ? payload : null);

          let pass = res.status === tc.expected_status;

          if (pass && tc.expected_response) {
            for (const [key, val] of Object.entries(tc.expected_response)) {
              if (res.body[key] !== val) {
                pass = false;
                break;
              }
            }
          }

          if (pass && tc.expected_tool_result) {
            const toolResult = res.body?.results?.[0]?.result;
            if (!toolResult) {
              pass = false;
            } else {
              for (const [key, val] of Object.entries(tc.expected_tool_result)) {
                if (toolResult[key] !== val) {
                  pass = false;
                  break;
                }
              }
            }
          }

          if (pass && tc.contains_text) {
            for (const text of tc.contains_text) {
              if (!res.raw || !res.raw.includes(text)) {
                pass = false;
                break;
              }
            }
          }

          if (pass) {
            console.log(`  ✅ PASS: [${tc.id}] ${tc.name}`);
            passed++;
          } else {
            console.error(`  ❌ FAIL: [${tc.id}] ${tc.name}`);
            failed++;
          }
        } catch (tcErr) {
          console.error(`  ❌ FAIL: [${tc.id}] ${tc.name} - ${tcErr.message}`);
          failed++;
        }
      }
      console.log('');
    }

    console.log(`----------------------------------------------------`);
    console.log(`Test Results Summary: ${passed} passed, ${failed} failed`);
    console.log(`----------------------------------------------------\n`);

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    server.close();
  }
}

executeTestSuite();
