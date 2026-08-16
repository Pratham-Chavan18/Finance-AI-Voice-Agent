/**
 * Kapture Finance - "Maya" AI Collections Voicebot
 * Mock Server & Vapi Webhook Handler
 *
 * This service handles tool-call webhooks from Vapi voicebot during collections calls.
 * All responses and state are simulated locally without connecting to external databases or third-party gateways.
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Razorpay = require('razorpay');

// Load environment variables from .env if present
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    for (const line of envContent.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
        const idx = trimmed.indexOf('=');
        const key = trimmed.substring(0, idx).trim().replace(/[^\w]/g, '');
        let val = trimmed.substring(idx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.substring(1, val.length - 1);
        }
        if (key) {
          process.env[key] = val;
        }
      }
    }
  }
}
loadEnv();

// Helper to obtain initialized Razorpay client on demand
function getRazorpayClient() {
  loadEnv();
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (keyId && keySecret) {
    try {
      return {
        client: new Razorpay({ key_id: keyId, key_secret: keySecret }),
        keyId,
        keySecret,
      };
    } catch (err) {
      console.error('[RAZORPAY_CLIENT_ERROR]', err.message);
    }
  }
  return null;
}

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware to parse incoming JSON payloads with graceful error handling
app.use(express.json({ strict: false }));
// Custom JSON parsing error handler
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    console.warn('[JSON_PARSE_WARNING]', `Malformed JSON received from ${req.method} ${req.path}:`, err.body);
    return res.status(400).json({ error: 'Invalid JSON payload', details: err.message });
  }
  next(err);
});
// Middleware to parse form submissions for demo payment flow
app.use(express.urlencoded({ extended: true }));

// CORS and preflight handling for Vapi webhook testing and browser access
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

// In-memory ledger for simulated demo payments
const demoPayments = new Map();

function getOrCreatePaymentRecord(paymentId, accountId = null) {
  if (!demoPayments.has(paymentId)) {
    let accountRef = 'ACC-****88392';
    if (accountId) {
      const cleanAcc = String(accountId).trim();
      accountRef = cleanAcc.length > 4 ? `${cleanAcc.substring(0, 4)}****${cleanAcc.slice(-3)}` : cleanAcc;
    }
    demoPayments.set(paymentId, {
      payment_id: paymentId,
      account_ref: accountRef,
      account_id: accountId ? String(accountId) : 'ACC-88392',
      amount: 8499,
      currency: 'INR',
      status: 'PENDING',
      transaction_id: null,
      razorpay_order_id: null,
      razorpay_payment_id: null,
      razorpay_signature: null,
      paid_at: null,
      demo: true,
    });
  }
  return demoPayments.get(paymentId);
}

// List of allowed disposition statuses as per collections workflow specification
const VALID_DISPOSITIONS = new Set([
  'PTP_AGREED',
  'ALREADY_PAID',
  'DISPUTED',
  'HARDSHIP_ESCALATED',
  'WRONG_PERSON',
  'DO_NOT_CALL',
  'NO_RESPONSE',
]);

// Valid communication channels for payment link dispatch
const VALID_CHANNELS = new Set(['SMS', 'WHATSAPP', 'BOTH']);

// Mock valid verification codes (e.g. birth year or last 4 digits)
const VALID_VERIFICATION_CODES = new Set(['1234', '1995']);

/**
 * Sanitizes arguments for logging to ensure PII and sensitive credentials are never written to logs.
 *
 * @param {string} toolName
 * @param {object} args
 * @returns {object} Sanitized arguments object
 */
function sanitizeArgsForLogging(toolName, args = {}) {
  const sanitized = { ...args };
  const sensitiveKeys = ['verification_code', 'pin', 'otp', 'ssn', 'password', 'dob'];

  sensitiveKeys.forEach((key) => {
    if (sanitized[key] !== undefined) {
      sanitized[key] = '[REDACTED]';
    }
  });

  return sanitized;
}

/**
 * Tool 1: verify_customer
 * Verifies customer identity using account_id and verification_code.
 * SECURITY: Never exposes debt balance or personal debt details from this endpoint.
 * STT RESILIENCE: Strips punctuation/spaces from verification code (e.g., "1995." -> "1995")
 */
function handleVerifyCustomer(args) {
  const { account_id, verification_code } = args;

  if (!account_id || verification_code === undefined || verification_code === null || verification_code === '') {
    return {
      verified: false,
      error: 'Missing required arguments: account_id and verification_code are required.',
    };
  }

  // Strip punctuation and whitespace from code to handle STT transcription errors
  // e.g., "1995." becomes "1995", "1 9 9 5" becomes "1995"
  let normalizedCode = String(verification_code).trim().replace(/[^\d]/g, '');
  
  if (!normalizedCode) {
    return {
      verified: false,
      account_id: String(account_id),
      message: 'Verification code must contain only digits.',
    };
  }

  const isVerified = VALID_VERIFICATION_CODES.has(normalizedCode);

  return {
    verified: isVerified,
    account_id: String(account_id),
    message: isVerified
      ? 'Customer identity successfully verified.'
      : 'Verification failed. The provided verification code is incorrect.',
  };
}

/**
 * Tool 2: log_promise_to_pay
 * Logs a Promise to Pay (PTP) commitment with a specific date and amount.
 */
function handleLogPromiseToPay(args) {
  const { account_id, ptp_date, amount } = args;

  if (!account_id || !ptp_date || amount === undefined || amount === null) {
    return {
      success: false,
      error: 'Missing required arguments: account_id, ptp_date, and amount are required.',
    };
  }

  const numericAmount = Number(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    return {
      success: false,
      error: 'Invalid amount: amount must be a positive number.',
    };
  }

  // Validate date format (YYYY-MM-DD or standard parsable date)
  const parsedDate = new Date(ptp_date);
  if (isNaN(parsedDate.getTime())) {
    return {
      success: false,
      error: 'Invalid ptp_date: must be a valid date string (e.g., YYYY-MM-DD).',
    };
  }

  const ptpId = `PTP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const formattedAmount = numericAmount.toLocaleString('en-IN');

  return {
    success: true,
    ptp_id: ptpId,
    account_id: String(account_id),
    confirmed_date: String(ptp_date),  // Changed from ptp_date to confirmed_date
    amount: numericAmount,
    message: `Promise to pay of ₹${formattedAmount} on ${ptp_date} recorded successfully.`,
  };
}

/**
 * Tool 3: send_payment_link
 * Dispatches a simulated payment URL via SMS, WhatsApp, or BOTH channels.
 */
function handleSendPaymentLink(args) {
  const { account_id, channel } = args;

  if (!account_id || !channel) {
    return {
      success: false,
      error: 'Missing required arguments: account_id and channel are required.',
    };
  }

  const normalizedChannel = String(channel).trim().toUpperCase();
  if (!VALID_CHANNELS.has(normalizedChannel)) {
    return {
      success: false,
      error: `Invalid channel '${channel}'. Supported channels are: SMS, WhatsApp, BOTH.`,
    };
  }

  // Generate unique demo payment identifier
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const cleanAccountId = String(account_id).replace(/[^a-zA-Z0-9]/g, '');
  const paymentId = `DEMO-${cleanAccountId || 'ACC'}-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`;

  // Pre-register payment record in demo store
  getOrCreatePaymentRecord(paymentId, account_id);

  // Derive public base URL from environment variable or default to production deployment
  const rawBaseUrl = process.env.PUBLIC_BASE_URL || 'https://kapture-ai-agent-maya.onrender.com';
  const publicBaseUrl = rawBaseUrl.replace(/\/+$/, '');
  const paymentLink = `${publicBaseUrl}/payment/${paymentId}`;

  let message = `Demo payment link prepared for ${normalizedChannel} delivery.`;
  if (normalizedChannel === 'BOTH') {
    message = 'Demo payment link prepared for SMS and WhatsApp delivery.';
  }

  return {
    success: true,
    account_id: String(account_id),
    channel: normalizedChannel,
    payment_id: paymentId,
    payment_link: paymentLink,
    message,
  };
}

/**
 * Tool 4: escalate_to_agent
 * Generates an escalation ticket to transfer the customer to a human representative.
 */
function handleEscalateToAgent(args) {
  const { account_id, reason } = args;

  if (!account_id || !reason) {
    return {
      success: false,
      error: 'Missing required arguments: account_id and reason are required.',
    };
  }

  const escalationId = `ESC-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

  return {
    success: true,
    escalation_id: escalationId,
    account_id: String(account_id),
    reason: String(reason),
    status: 'QUEUED_FOR_AGENT_TRANSFER',
    message: 'Call successfully escalated to a human supervisor/collections specialist.',
  };
}

/**
 * Tool 5: mark_disposition
 * Records the final outcome/disposition status of the collection call with notes and timestamp.
 */
function handleMarkDisposition(args) {
  const { account_id, status, notes } = args;

  if (!account_id || !status) {
    return {
      success: false,
      error: 'Missing required arguments: account_id and status are required.',
    };
  }

  const normalizedStatus = String(status).trim().toUpperCase();
  if (!VALID_DISPOSITIONS.has(normalizedStatus)) {
    return {
      success: false,
      error: `Invalid disposition status '${status}'. Allowed statuses: ${Array.from(VALID_DISPOSITIONS).join(', ')}`,
    };
  }

  const dispositionId = `DISP-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const timestamp = new Date().toISOString();

  return {
    success: true,
    disposition_id: dispositionId,
    account_id: String(account_id),
    status: normalizedStatus,
    notes: notes ? String(notes) : '',
    timestamp,
    message: `Call disposition '${normalizedStatus}' recorded successfully.`,
  };
}

/**
 * Dispatcher to route tool calls to their respective business handlers.
 */
function executeTool(toolName, args) {
  switch (toolName) {
    case 'verify_customer':
      return handleVerifyCustomer(args);
    case 'log_promise_to_pay':
      return handleLogPromiseToPay(args);
    case 'send_payment_link':
      return handleSendPaymentLink(args);
    case 'escalate_to_agent':
      return handleEscalateToAgent(args);
    case 'mark_disposition':
      return handleMarkDisposition(args);
    default:
      return {
        success: false,
        error: `Unknown tool '${toolName}'. Supported tools: verify_customer, log_promise_to_pay, send_payment_link, escalate_to_agent, mark_disposition.`,
      };
  }
}

/**
 * Health Check Endpoint
 * Returns { "status": "ok" }
 */
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

/**
 * Vapi Tool-Calls Webhook Endpoint
 *
 * Accepts Vapi webhook formats:
 * - standard message.toolCalls / message.toolCallList array
 * - root toolCalls array or single tool call object
 *
 * Responds with Vapi-compatible results array:
 * {
 *   "results": [
 *     {
 *       "toolCallId": "call_123",
 *       "result": { ... }
 *     }
 *   ]
 * }
 */
app.post('/webhook', (req, res) => {
  const payload = req.body;

  // Validate that a body exists and is an object
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return res.status(400).json({
      error: 'Bad Request',
      message: 'Request body must be a valid JSON object.',
    });
  }

  // Extract tool calls from standard Vapi structures or direct payloads
  let rawToolCalls = [];

  if (payload.message && typeof payload.message === 'object') {
    if (Array.isArray(payload.message.toolCalls)) {
      rawToolCalls = payload.message.toolCalls;
    } else if (Array.isArray(payload.message.toolCallList)) {
      rawToolCalls = payload.message.toolCallList;
    } else if (Array.isArray(payload.message.toolWithToolCallList)) {
      rawToolCalls = payload.message.toolWithToolCallList;
    } else if (payload.message.functionCall) {
      // Legacy function call format
      rawToolCalls = [payload.message.functionCall];
    }
  } else if (Array.isArray(payload.toolCalls)) {
    rawToolCalls = payload.toolCalls;
  } else if (Array.isArray(payload.toolCallList)) {
    rawToolCalls = payload.toolCallList;
  } else if (payload.function || payload.name || payload.toolCallId) {
    // Single tool call object at root
    rawToolCalls = [payload];
  } else if (payload.channel && payload.account_id) {
    // Direct Vapi Test Tool invocation for send_payment_link
    rawToolCalls = [
      {
        id: 'direct_send_payment_link_test',
        type: 'function',
        function: {
          name: 'send_payment_link',
          arguments: {
            channel: payload.channel,
            account_id: payload.account_id,
          },
        },
      },
    ];
  } else if (payload.verification_code !== undefined && payload.account_id) {
    // Direct Vapi Test Tool invocation for verify_customer
    rawToolCalls = [
      {
        id: 'direct_verify_customer_test',
        type: 'function',
        function: {
          name: 'verify_customer',
          arguments: {
            account_id: payload.account_id,
            verification_code: payload.verification_code,
          },
        },
      },
    ];
  } else if (payload.ptp_date !== undefined && payload.amount !== undefined) {
    // Direct Vapi Test Tool invocation for log_promise_to_pay
    rawToolCalls = [
      {
        id: 'direct_log_ptp_test',
        type: 'function',
        function: {
          name: 'log_promise_to_pay',
          arguments: {
            account_id: payload.account_id,
            ptp_date: payload.ptp_date,
            amount: payload.amount,
          },
        },
      },
    ];
  } else if (payload.reason !== undefined && payload.account_id) {
    // Direct Vapi Test Tool invocation for escalate_to_agent
    rawToolCalls = [
      {
        id: 'direct_escalate_test',
        type: 'function',
        function: {
          name: 'escalate_to_agent',
          arguments: {
            account_id: payload.account_id,
            reason: payload.reason,
          },
        },
      },
    ];
  } else if (payload.status !== undefined && payload.account_id) {
    // Direct Vapi Test Tool invocation for mark_disposition
    rawToolCalls = [
      {
        id: 'direct_disposition_test',
        type: 'function',
        function: {
          name: 'mark_disposition',
          arguments: {
            account_id: payload.account_id,
            status: payload.status,
            notes: payload.notes,
          },
        },
      },
    ];
  }

  if (rawToolCalls.length === 0) {
    return res.status(400).json({
      error: 'Bad Request',
      message: 'No valid tool calls found in the webhook payload. Expected message.toolCalls or toolCalls array.',
    });
  }

  const results = [];

  for (const call of rawToolCalls) {
    // Extract tool call ID
    const toolCallId = call.id || call.toolCallId || `call_${Math.random().toString(36).substring(2, 9)}`;

    // Extract tool name
    const toolName =
      (call.function && call.function.name) ||
      call.name ||
      call.toolName;

    if (!toolName) {
      results.push({
        toolCallId,
        result: {
          success: false,
          error: 'Tool name is missing from tool call definition.',
        },
      });
      continue;
    }

    // Extract and parse arguments safely (handles both object and JSON string arguments)
    let args = (call.function && call.function.arguments) || call.arguments || call.parameters || {};
    if (typeof args === 'string') {
      try {
        args = JSON.parse(args);
      } catch (err) {
        results.push({
          toolCallId,
          result: {
            success: false,
            error: `Malformed JSON in tool arguments: ${err.message}`,
          },
        });
        continue;
      }
    }

    // Console logging for audit - PII / credentials securely sanitized
    const sanitizedLogArgs = sanitizeArgsForLogging(toolName, args);
    console.log(
      `[${new Date().toISOString()}] [TOOL_CALL] Tool: ${toolName} | ToolCallId: ${toolCallId} | Args:`,
      JSON.stringify(sanitizedLogArgs)
    );

    // Execute the tool logic
    const toolResult = executeTool(toolName, args);
    
    // Detailed logging of tool result
    console.log(
      `[${new Date().toISOString()}] [TOOL_RESULT] Tool: ${toolName} | ToolCallId: ${toolCallId} | Result:`,
      JSON.stringify(toolResult)
    );

    // Push result with proper stringification for Vapi compatibility
    // Vapi expects result field to be either a string or properly formatted object
    results.push({
      toolCallId,
      result: JSON.stringify(toolResult),  // Stringify for Vapi webhook format
    });
  }

  // Final response logging
  console.log(
    `[${new Date().toISOString()}] [WEBHOOK_RESPONSE] Sending ${results.length} tool result(s) to Vapi`,
    JSON.stringify(results)
  );

  // Return Vapi-compatible response format
  return res.status(200).json({ results });
});

/**
 * Catch-all POST handler for root path
 * Routes misguided Vapi requests from `/` to `/webhook`
 */
app.post('/', (req, res) => {
  console.warn('[ROUTING_WARNING]', 'POST request received at / instead of /webhook. Forwarding...');
  // Forward to webhook handler
  return res.status(307).json({
    error: 'Not Found',
    message: 'Please POST to /webhook instead of /',
    hint: 'Update your Vapi tool URL to: https://fragile-pulsate-baking.ngrok-free.dev/webhook',
  });
});

/**
 * HTML Templates for Demo Payment Flow (Razorpay Test Mode Integration)
 */
function renderPaymentPage(paymentId) {
  const record = getOrCreatePaymentRecord(paymentId);
  const formattedAmount = record.amount.toLocaleString('en-IN');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Complete Your EMI Payment | Kapture Finance</title>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #f8fafc;
      color: #0f172a;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .payment-card {
      width: 100%;
      max-width: 480px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 8px 10px -6px rgba(15, 23, 42, 0.04);
      overflow: hidden;
    }
    .header {
      padding: 24px 28px 20px;
      border-bottom: 1px solid #f1f5f9;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .brand-group {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .brand-title {
      font-size: 20px;
      font-weight: 700;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 8px;
      letter-spacing: -0.3px;
    }
    .brand-icon {
      width: 28px;
      height: 28px;
      background: #1e3a8a;
      color: #ffffff;
      border-radius: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      font-weight: 800;
    }
    .brand-tagline {
      font-size: 12px;
      color: #64748b;
      font-weight: 500;
    }
    .demo-badge {
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      white-space: nowrap;
    }
    .content {
      padding: 28px;
    }
    .page-title-section {
      margin-bottom: 20px;
    }
    .page-title {
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4px;
      letter-spacing: -0.4px;
    }
    .page-subtitle {
      font-size: 13.5px;
      color: #64748b;
    }
    .demo-warning-box {
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 22px;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      font-size: 12.5px;
      color: #92400e;
      line-height: 1.45;
    }
    .demo-warning-box strong {
      color: #78350f;
    }
    .section-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 20px;
    }
    .card-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 11px;
      font-size: 13px;
      color: #475569;
    }
    .card-row:last-child {
      margin-bottom: 0;
    }
    .card-row .value {
      font-weight: 600;
      color: #0f172a;
    }
    .badge-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      background: #e2e8f0;
      color: #334155;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 600;
    }
    .summary-card {
      background: #ffffff;
      border: 1.5px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 22px;
    }
    .summary-card .summary-title {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      font-weight: 700;
      color: #64748b;
      margin-bottom: 12px;
    }
    .summary-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
      font-size: 13.5px;
      color: #475569;
    }
    .summary-row.total {
      margin-top: 12px;
      margin-bottom: 0;
      padding-top: 12px;
      border-top: 1px dashed #cbd5e1;
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
    }
    .total-amount {
      font-size: 22px;
      color: #1e3a8a;
      font-weight: 800;
    }
    .settlement-indicator {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      border-radius: 10px;
      padding: 12px 14px;
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 24px;
      font-size: 12.5px;
      color: #065f46;
    }
    .settlement-icon {
      width: 20px;
      height: 20px;
      background: #059669;
      color: #ffffff;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 800;
      flex-shrink: 0;
    }
    .pay-btn {
      width: 100%;
      background: #1e3a8a;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      padding: 15px;
      font-size: 16px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(30, 58, 138, 0.2);
      transition: background-color 0.15s ease, transform 0.1s ease;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }
    .pay-btn:hover {
      background: #1e40af;
      transform: translateY(-1px);
    }
    .pay-btn:active {
      transform: translateY(1px);
    }
    .pay-btn:disabled {
      background: #94a3b8;
      cursor: not-allowed;
      transform: none;
    }
    .security-footer {
      text-align: center;
      font-size: 11.5px;
      color: #64748b;
      margin-top: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }
  </style>
</head>
<body>
  <div class="payment-card">
    <div class="header">
      <div class="brand-group">
        <div class="brand-title">
          <span class="brand-icon">K</span>
          <span>Kapture Finance</span>
        </div>
        <div class="brand-tagline">Responsible Lending. Empowering You.</div>
      </div>
      <span class="demo-badge">DEMO MODE</span>
    </div>

    <div class="content">
      <div class="page-title-section">
        <h1 class="page-title">Complete Your EMI Payment</h1>
        <p class="page-subtitle">Secure and simple payment experience</p>
      </div>

      <div class="demo-warning-box">
        <span style="font-size: 16px;">⚠️</span>
        <div>
          <strong>Demo Payment:</strong> No real money will be charged. This is a Razorpay Test Mode assessment simulation.
        </div>
      </div>

      <div class="section-card">
        <div class="card-row">
          <span>Account Reference</span>
          <span class="badge-code">${record.account_ref}</span>
        </div>
        <div class="card-row">
          <span>Loan Product</span>
          <span class="value">Personal Loan EMI</span>
        </div>
        <div class="card-row">
          <span>Payment ID</span>
          <span class="badge-code">${record.payment_id}</span>
        </div>
      </div>

      <div class="summary-card">
        <div class="summary-title">Payment Summary</div>
        <div class="summary-row">
          <span>Amount Due</span>
          <span>₹${formattedAmount}</span>
        </div>
        <div class="summary-row">
          <span>Late Fee Waiver</span>
          <span style="color: #059669; font-weight: 600;">-₹0.00 (Applied)</span>
        </div>
        <div class="summary-row">
          <span>Convenience Fee</span>
          <span style="color: #059669; font-weight: 600;">FREE</span>
        </div>
        <div class="summary-row total">
          <span>Total Payable</span>
          <span class="total-amount">₹${formattedAmount}</span>
        </div>
      </div>

      <div class="settlement-indicator">
        <div class="settlement-icon">✓</div>
        <div>
          <strong>Razorpay Test Mode:</strong> Supports simulated UPI, Test Cards (4111...), Netbanking, and Wallets.
        </div>
      </div>

      <button type="button" class="pay-btn" id="pay-button">
        <span>Pay ₹${formattedAmount} →</span>
      </button>

      <div id="payment-error-msg" style="display:none; margin-top: 14px; padding: 10px 14px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; color: #991b1b; font-size: 13px; text-align: center;"></div>

      <div class="security-footer">
        <span>🔒</span>
        <span>Simulated 256-Bit SSL Demo Gateway • Zero Financial Credentials Required</span>
      </div>
    </div>
  </div>

  <script>
    document.getElementById('pay-button').addEventListener('click', async function (e) {
      e.preventDefault();
      const btn = document.getElementById('pay-button');
      const errDiv = document.getElementById('payment-error-msg');
      errDiv.style.display = 'none';
      const originalHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span>Initiating Razorpay Checkout...</span>';

      try {
        // 1. Create Razorpay test order from backend
        const orderRes = await fetch('/api/payment/${encodeURIComponent(paymentId)}/order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        const orderData = await orderRes.json();

        if (!orderData.success || !orderData.key_id || !orderData.order_id) {
          throw new Error(orderData.error || orderData.details || 'Failed to create Razorpay test order.');
        }

        // 2. Ensure Razorpay Checkout SDK is ready
        if (typeof Razorpay === 'undefined') {
          throw new Error('Razorpay Checkout SDK not loaded. Please check your internet connection.');
        }

        // 3. Configure Razorpay Standard Checkout
        const options = {
          key: orderData.key_id,
          amount: orderData.amount || 849900,
          currency: orderData.currency || 'INR',
          name: 'Kapture Finance',
          description: 'EMI Payment - Demo',
          order_id: orderData.order_id,
          handler: async function (response) {
            btn.innerHTML = '<span>Verifying Payment Signature...</span>';
            try {
              // 4. Send response to backend for HMAC SHA256 signature verification
              const verifyRes = await fetch('/api/payment/${encodeURIComponent(paymentId)}/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature
                })
              });
              const verifyData = await verifyRes.json();

              if (verifyData.success) {
                window.location.href = verifyData.redirect || ('/payment/success/${encodeURIComponent(paymentId)}');
              } else {
                errDiv.textContent = 'Payment verification failed: ' + (verifyData.error || 'Invalid signature');
                errDiv.style.display = 'block';
                btn.disabled = false;
                btn.innerHTML = originalHtml;
              }
            } catch (verErr) {
              errDiv.textContent = 'Verification network error: ' + verErr.message;
              errDiv.style.display = 'block';
              btn.disabled = false;
              btn.innerHTML = originalHtml;
            }
          },
          prefill: {
            name: 'Demo Customer',
            email: 'customer@kapturefinance.demo',
            contact: '9876543210'
          },
          notes: {
            payment_id: '${paymentId}',
            loan_type: 'Personal Loan EMI'
          },
          theme: {
            color: '#1e3a8a'
          },
          modal: {
            ondismiss: function () {
              btn.disabled = false;
              btn.innerHTML = originalHtml;
            }
          }
        };

        const rzp = new Razorpay(options);
        rzp.on('payment.failed', function (resp) {
          errDiv.textContent = 'Payment failed: ' + (resp.error ? resp.error.description : 'Transaction cancelled');
          errDiv.style.display = 'block';
          btn.disabled = false;
          btn.innerHTML = originalHtml;
        });
        rzp.open();

      } catch (err) {
        errDiv.textContent = err.message;
        errDiv.style.display = 'block';
        btn.disabled = false;
        btn.innerHTML = originalHtml;
      }
    });
  </script>
</body>
</html>`;
}

function renderSuccessPage(paymentId) {
  const record = getOrCreatePaymentRecord(paymentId);
  const formattedAmount = record.amount.toLocaleString('en-IN');
  const txnId = record.transaction_id || record.razorpay_payment_id || `TXN-${Date.now()}-8839`;
  const razorpayPaymentId = record.razorpay_payment_id || txnId;
  const razorpayOrderId = record.razorpay_order_id || 'N/A';
  const paidAt = record.paid_at || new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Payment Successful | Kapture Finance</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #f8fafc;
      color: #0f172a;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .success-card {
      width: 100%;
      max-width: 480px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 8px 10px -6px rgba(15, 23, 42, 0.04);
      overflow: hidden;
      text-align: center;
    }
    .header {
      padding: 24px 28px 16px;
      border-bottom: 1px solid #f1f5f9;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .brand-group {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
    }
    .brand-title {
      font-size: 18px;
      font-weight: 700;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .brand-icon {
      width: 24px;
      height: 24px;
      background: #1e3a8a;
      color: #ffffff;
      border-radius: 5px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 800;
    }
    .brand-tagline {
      font-size: 11px;
      color: #64748b;
      font-weight: 500;
    }
    .demo-badge {
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }
    .content {
      padding: 28px;
    }
    .success-icon-wrapper {
      width: 64px;
      height: 64px;
      background: #ecfdf5;
      border: 2px solid #a7f3d0;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 16px;
      color: #059669;
      font-size: 30px;
      font-weight: 800;
    }
    .title-section h1 {
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4px;
      letter-spacing: -0.4px;
    }
    .title-section p {
      font-size: 13.5px;
      color: #64748b;
      margin-bottom: 22px;
    }
    .amount-display {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 22px;
    }
    .amount-label {
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      font-weight: 600;
      color: #64748b;
    }
    .amount-val {
      font-size: 28px;
      font-weight: 800;
      color: #0f172a;
      margin-top: 4px;
    }
    .receipt-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 22px;
      text-align: left;
    }
    .receipt-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 11px;
      font-size: 13px;
      color: #475569;
    }
    .receipt-row:last-child {
      margin-bottom: 0;
    }
    .receipt-row .val {
      font-weight: 600;
      color: #0f172a;
    }
    .badge-status {
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 700;
    }
    .badge-code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      background: #e2e8f0;
      color: #334155;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 600;
    }
    .disclaimer-box {
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 10px;
      padding: 12px 14px;
      font-size: 12px;
      color: #92400e;
      margin-bottom: 24px;
      line-height: 1.45;
      text-align: left;
    }
    .return-btn {
      display: block;
      width: 100%;
      background: #1e3a8a;
      color: #ffffff;
      text-decoration: none;
      border-radius: 10px;
      padding: 14px;
      font-size: 15px;
      font-weight: 700;
      box-shadow: 0 4px 12px rgba(30, 58, 138, 0.2);
      transition: background-color 0.15s ease, transform 0.1s ease;
    }
    .return-btn:hover {
      background: #1e40af;
      transform: translateY(-1px);
    }
  </style>
</head>
<body>
  <div class="success-card">
    <div class="header">
      <div class="brand-group">
        <div class="brand-title">
          <span class="brand-icon">K</span>
          <span>Kapture Finance</span>
        </div>
        <div class="brand-tagline">Responsible Lending. Empowering You.</div>
      </div>
      <span class="demo-badge">DEMO MODE</span>
    </div>

    <div class="content">
      <div class="success-icon-wrapper">✓</div>

      <div class="title-section">
        <h1>Payment Successful</h1>
        <p>Razorpay Test Mode Transaction Completed</p>
      </div>

      <div class="amount-display">
        <div class="amount-label">Amount Paid</div>
        <div class="amount-val">₹${formattedAmount}</div>
      </div>

      <div class="receipt-card">
        <div class="receipt-row">
          <span>Payment Status</span>
          <span class="badge-status">PAID (Razorpay Test Mode)</span>
        </div>
        <div class="receipt-row">
          <span>Razorpay Payment ID</span>
          <span class="badge-code">${razorpayPaymentId}</span>
        </div>
        <div class="receipt-row">
          <span>Razorpay Order ID</span>
          <span class="badge-code">${razorpayOrderId}</span>
        </div>
        <div class="receipt-row">
          <span>Account Reference</span>
          <span class="badge-code">${record.account_ref}</span>
        </div>
        <div class="receipt-row">
          <span>Timestamp</span>
          <span class="val">${paidAt}</span>
        </div>
      </div>

      <div class="disclaimer-box">
        ⚠️ <strong>TEST MODE — No real money was charged:</strong> This was a simulated Razorpay Test Mode transaction conducted for assessment verification.
      </div>

      <a href="/payment/${encodeURIComponent(paymentId)}" class="return-btn">Return to Kapture Finance</a>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Demo Payment Routes & Razorpay Endpoints
 */

// 1. POST /api/payment/:paymentId/order (Create Razorpay Test Order)
app.post('/api/payment/:paymentId/order', async (req, res) => {
  const paymentId = req.params.paymentId;
  const record = getOrCreatePaymentRecord(paymentId);

  const rzpConfig = getRazorpayClient();
  if (rzpConfig) {
    try {
      const order = await rzpConfig.client.orders.create({
        amount: 849900, // paise = ₹8,499
        currency: 'INR',
        receipt: paymentId.substring(0, 40),
        notes: {
          account_id: record.account_id,
          payment_id: paymentId,
        },
      });

      record.razorpay_order_id = order.id;

      return res.status(200).json({
        success: true,
        key_id: rzpConfig.keyId,
        order_id: order.id,
        amount: order.amount,
        currency: order.currency,
        account_ref: record.account_ref,
      });
    } catch (err) {
      console.error('[RAZORPAY_ORDER_ERROR]', err.message);
      return res.status(500).json({
        success: false,
        error: 'Failed to create Razorpay test order: ' + err.message,
      });
    }
  }

  return res.status(500).json({
    success: false,
    error: 'Razorpay Test credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured in server environment.',
  });
});

// 2. POST /api/payment/:paymentId/verify (Verify Razorpay Payment Signature)
app.post('/api/payment/:paymentId/verify', (req, res) => {
  const paymentId = req.params.paymentId;
  const record = getOrCreatePaymentRecord(paymentId);
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({
      success: false,
      error: 'Missing required Razorpay payment verification parameters.',
    });
  }

  const rzpConfig = getRazorpayClient();
  if (!rzpConfig || !rzpConfig.keySecret) {
    return res.status(500).json({
      success: false,
      error: 'Razorpay secret key not configured on server.',
    });
  }

  const text = `${razorpay_order_id}|${razorpay_payment_id}`;
  const generatedSignature = crypto
    .createHmac('sha256', rzpConfig.keySecret)
    .update(text)
    .digest('hex');

  let isValid = false;
  try {
    const genBuf = Buffer.from(generatedSignature, 'utf8');
    const sigBuf = Buffer.from(String(razorpay_signature), 'utf8');
    if (genBuf.length === sigBuf.length && crypto.timingSafeEqual(genBuf, sigBuf)) {
      isValid = true;
    }
  } catch (e) {
    isValid = false;
  }

  if (!isValid) {
    return res.status(400).json({
      success: false,
      error: 'Payment verification failed. Invalid Razorpay signature.',
    });
  }

  // Mark local payment as PAID only after successful signature verification
  record.status = 'PAID';
  record.razorpay_order_id = razorpay_order_id;
  record.razorpay_payment_id = razorpay_payment_id;
  record.transaction_id = razorpay_payment_id;
  record.razorpay_signature = razorpay_signature;
  record.paid_at = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const isJson = (req.headers.accept && req.headers.accept.includes('application/json')) ||
                 (req.headers['content-type'] && req.headers['content-type'].includes('application/json'));

  if (isJson) {
    return res.status(200).json({
      success: true,
      message: 'Payment verified and recorded successfully.',
      payment_id: record.payment_id,
      razorpay_payment_id: record.razorpay_payment_id,
      transaction_id: record.transaction_id,
      status: record.status,
      redirect: `/payment/success/${encodeURIComponent(paymentId)}`,
    });
  }

  res.redirect(`/payment/success/${encodeURIComponent(paymentId)}`);
});

// 3. GET /payment/:paymentId and alias /checkout/:paymentId
app.get(['/payment/:paymentId', '/checkout/:paymentId'], (req, res) => {
  const paymentId = req.params.paymentId || 'DEMO-101';
  res.status(200).send(renderPaymentPage(paymentId));
});

// 4. POST /payment/:paymentId/pay (Simulate payment processing)
app.post(['/payment/:paymentId/pay', '/checkout/:paymentId/pay'], (req, res) => {
  const paymentId = req.params.paymentId || 'DEMO-101';
  const record = getOrCreatePaymentRecord(paymentId);

  record.status = 'PAID';
  record.razorpay_payment_id = `pay_sim_${Date.now()}`;
  record.transaction_id = record.razorpay_payment_id;
  record.paid_at = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const isJson = (req.headers.accept && req.headers.accept.includes('application/json')) ||
                 (req.headers['content-type'] && req.headers['content-type'].includes('application/json'));

  if (isJson) {
    return res.status(200).json({
      success: true,
      message: 'Demo payment simulated successfully.',
      payment_id: record.payment_id,
      transaction_id: record.transaction_id,
      razorpay_payment_id: record.razorpay_payment_id,
      amount: record.amount,
      currency: record.currency,
      status: record.status,
      demo: true,
      redirect: `/payment/success/${encodeURIComponent(paymentId)}`,
    });
  }

  res.redirect(`/payment/success/${encodeURIComponent(paymentId)}`);
});

// 5. GET /payment/success/:paymentId and alias /checkout/success/:paymentId
app.get(['/payment/success/:paymentId', '/checkout/success/:paymentId'], (req, res) => {
  const paymentId = req.params.paymentId || 'DEMO-101';
  const record = getOrCreatePaymentRecord(paymentId);
  if (record.status !== 'PAID') {
    record.status = 'PAID';
    record.razorpay_payment_id = `pay_sim_${Date.now()}`;
    record.transaction_id = record.razorpay_payment_id;
    record.paid_at = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  }
  res.status(200).send(renderSuccessPage(paymentId));
});

// 6. GET /api/payment/:paymentId (JSON status endpoint)
app.get('/api/payment/:paymentId', (req, res) => {
  const paymentId = req.params.paymentId;
  const record = getOrCreatePaymentRecord(paymentId);

  res.status(200).json({
    success: true,
    payment_id: record.payment_id,
    transaction_id: record.transaction_id,
    razorpay_order_id: record.razorpay_order_id,
    razorpay_payment_id: record.razorpay_payment_id,
    amount: record.amount,
    currency: record.currency,
    status: record.status,
    demo: true,
  });
});

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
});

// Global error handling middleware
app.use((err, req, res, next) => {
  console.error('[SERVER_ERROR]', err);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message || 'An unexpected server error occurred.',
  });
});

// Start the server if executed directly
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(` Kapture Finance "Maya" Voicebot Mock Server running`);
    console.log(` Port: ${PORT}`);
    console.log(` Health Check: http://localhost:${PORT}/health`);
    console.log(` Webhook URL:  http://localhost:${PORT}/webhook`);
    console.log(`====================================================`);
  });
}

module.exports = app;
