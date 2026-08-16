# Kapture Finance — Maya Collections Voicebot

An AI-powered voice collections assistant built for the Kapture Finance AI Delivery take-home assignment. The system integrates Vapi for conversational voice orchestration with a Node.js mock server that handles webhook tool execution, customer authentication, Promise-to-Pay logging, human escalation, call disposition recording, and Razorpay Test Mode demo payment workflows.

---

## 1. Project Overview

**Maya** is an empathetic, compliant, and structured AI collections voice specialist representing Kapture Finance. Maya assists customers with overdue loan EMIs, gathers repayment commitments, generates dynamic payment links, and manages call outcomes while adhering strictly to banking compliance and data privacy standards.

### Core Objectives
- **Customer Identity Verification**: Enforces strict pre-disclosure authentication before disclosing any overdue loan amount or debt information.
- **Overdue Payment Conversation**: Clearly communicates overdue EMI amounts (₹8,499) and assesses customer repayment intent.
- **Promise-to-Pay (PTP) Recording**: Captures formal repayment date commitments and registers them with unique tracking IDs.
- **Payment Link Generation**: Produces dynamic checkout links delivered over customer-preferred channels (SMS, WhatsApp, or both).
- **Hardship & Dispute Escalation**: Detects financial distress, medical emergencies, or account disputes and creates human-handoff escalation tickets.
- **Call Disposition Recording**: Logs standardized operational call outcomes with timestamps and contextual notes.
- **Payment Demonstration**: Integrates an interactive Razorpay Test Mode checkout interface and backend signature verification flow.
- **Call Completion**: Concludes calls cleanly via conversational sign-off and call termination tools.

---

## 2. Architecture

```mermaid
flowchart TD
    subgraph Voice_Layer["Voice & Telephony Layer"]
        Customer(["Customer / Phone Call"])
        Vapi["Vapi Voice Orchestrator\n(GPT-4.1 / Soniox STT / Elliot TTS)"]
    end

    subgraph Webhook_Layer["Webhook & Integration Layer"]
        Tunnel["HTTPS Tunnel (ngrok / Public URL)"]
        Server["Node.js Mock Server\n(Express)"]
    end

    subgraph Tool_Handlers["Tool Handlers & Logic"]
        T1["verify_customer"]
        T2["log_promise_to_pay"]
        T3["send_payment_link"]
        T4["escalate_to_agent"]
        T5["mark_disposition"]
    end

    subgraph Payment_Layer["Demo Payment Subsystem"]
        PayPage["Demo Checkout Page\n(/payment/:paymentId)"]
        Rzp["Razorpay Test Mode Gateway"]
        Verify["HMAC-SHA256 Signature Verification\n(/api/payment/:paymentId/verify)"]
        SuccessPage["Confirmation Receipt Page\n(/payment/success/:paymentId)"]
    end

    Customer <-->|Audio Stream| Vapi
    Vapi -->|Tool Call POST /webhook| Tunnel
    Tunnel --> Server
    Server --> T1 & T2 & T3 & T4 & T5
    T1 & T2 & T3 & T4 & T5 -->|JSON Result| Server
    Server -->|Tool Results Response| Vapi

    T3 -.->|Generates URL| PayPage
    PayPage -->|POST /order| Server
    Server -->|Create Order| Rzp
    Rzp -->|Payment Response| PayPage
    PayPage -->|POST /verify| Verify
    Verify -->|Redirect / Success| SuccessPage
```

### Supporting Architecture Documentation
- Detailed High-Level Design: [`docs/HLD_Document.md`](docs/HLD_Document.md)
- Architectural Diagram: [`docs/System_Architecture.png`](docs/System_Architecture.png)

---

## 3. Features

- **`verify_customer`**: Validates customer identity against pre-configured verification codes and prevents premature debt disclosure.
- **`log_promise_to_pay`**: Validates repayment dates and positive amounts, formatting Indian Rupee currency representations and issuing unique PTP tracking IDs.
- **`send_payment_link`**: Generates unique payment records and dynamic checkout URLs for SMS, WhatsApp, or multi-channel delivery.
- **`escalate_to_agent`**: Queues escalation records when interactions exceed voicebot authority (financial hardship, disputes).
- **`mark_disposition`**: Records 7 standardized collections disposition codes (`PTP_AGREED`, `ALREADY_PAID`, `DISPUTED`, `HARDSHIP_ESCALATED`, `WRONG_PERSON`, `DO_NOT_CALL`, `NO_RESPONSE`).
- **Vapi `end_sales_call`**: Utilizes Vapi built-in call termination tool to cleanly end the voice call session after disposition.
- **Dynamic Demo Payment Checkout**: Serves a mobile-responsive payment page at `/payment/:paymentId` with Razorpay Standard Checkout integration.
- **Razorpay Test Mode Order & Verification**: Creates test orders via Razorpay API/SDK and validates payment authenticity using HMAC-SHA256 signature verification.
- **Payment Status Inspection**: Provides a REST API endpoint at `/api/payment/:paymentId` to check real-time transaction status.
- **PII Log Sanitization**: Automatically redacts verification codes, PINs, and sensitive values in console logs.
- **Automated Test Suite**: Full test harness covering routing, webhook payloads, tool handlers, payment workflows, and signature verification (**30 passed, 0 failed**).

---

## 4. VAPI Configuration

The assistant configuration is designed for Vapi, leveraging an LLM backbone with tool calling.

- **Assistant Name**: Maya (Kapture Finance Collections Specialist)
- **Model**: OpenAI GPT-4.1
- **Speech-to-Text (STT)**: Soniox STT RT v5
- **Text-to-Speech (TTS)**: Vapi Elliot v2
- **System Prompt**: Fully defined in [`vapi/system_prompt.txt`](vapi/system_prompt.txt)
- **Tool Definitions**: JSON schemas configured in [`vapi/tool_definitions.json`](vapi/tool_definitions.json)

### VAPI End-to-End Business Flow
```text
Customer Identity Verification (verify_customer)
  │
  ├─► [Failure / Wrong Person] ──► Log Disposition (WRONG_PERSON / NO_RESPONSE) ──► End Call
  │
  ▼
Disclose Overdue EMI (₹8,499) & Assess Situation
  │
  ├─► [Hardship / Dispute] ──────► Escalate to Agent ──► Log Disposition ──────────► End Call
  │
  ▼
Obtain Repayment Commitment
  │
  ├─► Log Promise to Pay (log_promise_to_pay)
  │
  ▼
Send Payment Link (send_payment_link)
  │
  ▼
Record Final Disposition (mark_disposition)
  │
  ▼
Polite Closing & End Call (end_sales_call)
```

---

## 5. Tool Reference

The assistant utilizes 5 custom webhook tools and 1 Vapi built-in platform tool.

### Custom Webhook Tools

| Tool Name | Type | Purpose | Required Parameters |
| :--- | :--- | :--- | :--- |
| `verify_customer` | Custom Webhook | Authenticates customer identity before financial disclosure. | `account_id`, `verification_code` |
| `log_promise_to_pay` | Custom Webhook | Records a formal Promise to Pay with repayment date and amount. | `account_id`, `ptp_date`, `amount` |
| `send_payment_link` | Custom Webhook | Generates a dynamic demo payment link for SMS, WhatsApp, or both. | `account_id`, `channel` (`SMS`, `WhatsApp`, `BOTH`) |
| `escalate_to_agent` | Custom Webhook | Queues an escalation ticket to hand off the call to a human supervisor. | `account_id`, `reason` |
| `mark_disposition` | Custom Webhook | Records the final call outcome code, timestamp, and notes. | `account_id`, `status` (`PTP_AGREED`, `ALREADY_PAID`, `DISPUTED`, `HARDSHIP_ESCALATED`, `WRONG_PERSON`, `DO_NOT_CALL`, `NO_RESPONSE`), `notes` |

### Built-In Platform Tools

| Tool Name | Type | Purpose |
| :--- | :--- | :--- |
| `end_sales_call` | Vapi Built-In | Terminates the active voice call session once final disposition is recorded and polite sign-off is completed. |

---

## 6. Mock Server Setup & API Reference

The backend is a self-contained Node.js & Express server located in `mock-server/server.js`.

### Endpoints Reference

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Health check endpoint returning `{ "status": "ok" }`. |
| `OPTIONS` | `/webhook` | CORS preflight handling for browser and Vapi integrations (returns HTTP 204). |
| `POST` | `/webhook` | Main Vapi tool-calls webhook dispatcher. Processes standard Vapi `message.toolCalls` structures as well as direct tool testing payloads. |
| `GET` | `/payment/:paymentId` | Serves the responsive HTML5 checkout page with embedded Razorpay checkout script. |
| `GET` | `/checkout/:paymentId` | Alias route for the demo payment page. |
| `POST` | `/api/payment/:paymentId/order` | Creates a Razorpay Test Mode order (`amount: 849900` paise = ₹8,499 INR) using Razorpay SDK. |
| `POST` | `/api/payment/:paymentId/verify` | Verifies the Razorpay payment HMAC-SHA256 signature and marks the record as `PAID`. |
| `POST` | `/payment/:paymentId/pay` | Fallback / simulated payment endpoint that marks payment status as `PAID` without requiring external client execution. |
| `POST` | `/checkout/:paymentId/pay` | Alias route for simulated payment. |
| `GET` | `/payment/success/:paymentId` | Serves the payment confirmation receipt page displaying transaction ID and timestamp. |
| `GET` | `/checkout/success/:paymentId` | Alias route for confirmation receipt. |
| `GET` | `/api/payment/:paymentId` | Returns the JSON representation of a payment record (status, order ID, payment ID, amount, demo flag). |

---

## 7. Payment Flow

The payment subsystem provides an end-to-end demonstration using Razorpay Test Mode.

```text
1. VAPI Voice Agent executes send_payment_link(account_id, channel)
   │
   ▼
2. Webhook (/webhook) registers payment record & returns dynamic URL:
   https://<host>/payment/DEMO-ACC101-L7X9K-4821
   │
   ▼
3. Customer opens demo payment page in browser (/payment/:paymentId)
   │
   ▼
4. Frontend initiates test order creation:
   POST /api/payment/:paymentId/order
   │
   ▼
5. Backend creates order via Razorpay SDK (849,900 paise / ₹8,499 INR)
   │
   ▼
6. Razorpay Standard Checkout modal opens (supports test UPI, test cards, netbanking)
   │
   ▼
7. On payment completion, checkout modal returns signature data:
   - razorpay_order_id
   - razorpay_payment_id
   - razorpay_signature
   │
   ▼
8. Frontend submits credentials for verification:
   POST /api/payment/:paymentId/verify
   │
   ▼
9. Backend validates HMAC-SHA256 signature against RAZORPAY_KEY_SECRET:
   Signature = HMAC_SHA256(order_id + "|" + payment_id, secret)
   │
   ▼
10. Backend marks record as PAID and redirects to /payment/success/:paymentId
```

> **Note**: This is a test/demo payment integration running in Razorpay Test Mode. No real financial charges or live banking transactions take place.

---

## 8. Testing

**Automated Test Suite: 30 passed, 0 failed**

The test suite is located in [`mock-server/test/mock-server.test.js`](mock-server/test/mock-server.test.js) and executed via [`mock-server/test.js`](mock-server/test.js).

### Test Coverage Across 8 Test Suites

1. **Suite 1: Health & Routing**
   - `GET /health` returns HTTP 200 and `{ status: 'ok' }`
   - `GET /unknown-route` returns HTTP 404
2. **Suite 2: Webhook Protocol & Validation**
   - `POST /webhook` without tool calls returns HTTP 400
   - `OPTIONS /webhook` returns HTTP 204 for CORS preflight
   - Webhook properly parses stringified tool arguments
   - Direct `send_payment_link` test payload returns HTTP 200 with dynamic link
3. **Suite 3: `verify_customer` Tool**
   - Returns `verified: true` for valid codes without exposing debt info
   - Returns `verified: true` for alternative valid code
   - Returns `verified: false` for invalid verification code
4. **Suite 4: `log_promise_to_pay` Tool**
   - Validates positive amount and date parsing, returning formatted ₹8,499 INR message
5. **Suite 5: `send_payment_link` Tool**
   - Supports `SMS` channel
   - Supports `WhatsApp` channel
   - Supports `BOTH` channel
   - Generates dynamic payment link pointing to `/payment/:paymentId`
6. **Suite 6: `escalate_to_agent` Tool**
   - Creates escalation record and returns `escalation_id`
7. **Suite 7: `mark_disposition` Tool**
   - Validates all 7 disposition statuses (`PTP_AGREED`, `ALREADY_PAID`, `DISPUTED`, `HARDSHIP_ESCALATED`, `WRONG_PERSON`, `DO_NOT_CALL`, `NO_RESPONSE`) and returns timestamp
8. **Suite 8: Payment Flow & Razorpay Test Mode**
   - `GET /payment/:paymentId` serves checkout page
   - `GET /payment/:paymentId` embeds Razorpay checkout script
   - `POST /api/payment/:paymentId/order` creates Razorpay test order with 849,900 paise
   - `POST /api/payment/:paymentId/verify` rejects missing verification parameters with HTTP 400
   - `POST /api/payment/:paymentId/verify` marks payment status as `PAID` upon valid signature
   - `POST /payment/:paymentId/pay` simulates successful payment and returns transaction ID
   - `GET /payment/success/:paymentId` serves payment confirmation page
   - `GET /api/payment/:paymentId` returns correct JSON payment status

---

## 9. Running Locally

### Prerequisites
- Node.js (v16.0.0 or higher)
- npm (or yarn)

### Step 1: Install Dependencies
```bash
cd mock-server
npm install
```

### Step 2: Start the Server
```bash
node server.js
```
The server starts on `http://localhost:3000`.

### Step 3: Run the Automated Tests
```bash
node test.js
```
*Note: `npm test` also executes `node test.js`.*

---

## 10. Project Structure

```
Kapture-collection-voicebot/
├── docs/
│   ├── HLD_Document.md                  # Comprehensive High-Level Design document
│   └── System_Architecture.png          # System architecture visual diagram
├── mock-server/
│   ├── test/
│   │   └── mock-server.test.js          # 30-assertion automated test suite
│   ├── package.json                     # Node.js dependencies and script definitions
│   ├── package-lock.json                # Locked dependency tree
│   ├── server.js                        # Express server, Vapi webhook, and payment handlers
│   └── test.js                          # Test runner entrypoint
├── vapi/
│   ├── system_prompt.txt                # Maya conversational system prompt and state guidelines
│   └── tool_definitions.json            # Vapi function schema definitions for all 5 tools
├── .gitignore                           # Git ignore rules for node_modules, .env, and logs
└── README.md                            # Project documentation
```

---

## 11. Environment Variables

Environment variables are loaded from `mock-server/.env` or the runtime environment.

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `PORT` | Port for the Express server | `3000` |
| `PUBLIC_BASE_URL` | Public URL prefix used when generating payment links | `https://<your-ngrok-tunnel>.ngrok-free.dev` |
| `RAZORPAY_KEY_ID` | Razorpay Test Key ID for order creation | `rzp_test_...` |
| `RAZORPAY_KEY_SECRET` | Razorpay Test Key Secret for signature verification | `...` |

### Security Guardrails
- **No Committed Secrets**: `.env` is ignored by Git in [`.gitignore`](.gitignore).
- **Zero Financial Credential Exposure**: Maya never asks for or logs card details, CVV, OTPs, or UPI PINs.
- **PII Log Sanitization**: All tool argument logging passes through `sanitizeArgsForLogging()`, masking verification codes, PINs, and sensitive values with `[REDACTED]`.
- **Pre-Authentication Lock**: The voicebot will not disclose overdue amounts, debt status, or financial summaries until `verify_customer` returns `verified: true`.
- **Cryptographic Verification**: Payment authenticity is strictly validated via HMAC-SHA256 before marking records as paid.

---

## 12. Demo & Limitations

- **Take-Home Assessment Scope**: This implementation was developed specifically as a take-home assessment for Kapture Finance.
- **In-Memory Ledger**: State and payment records are maintained in-memory for testing and evaluation without requiring external database provisioning.
- **Razorpay Test Mode**: All payment flows use Razorpay Test Mode with zero real financial transactions or money movement.
- **Voice Orchestration**: Outbound and inbound voice sessions are orchestrated via the Vapi platform connected to the local mock server via an HTTPS tunnel.

---

## 13. Submission Notes

This repository provides all artifacts required for technical evaluation:
- **Vapi System Prompt & Guidelines**: Fully documented in [`vapi/system_prompt.txt`](vapi/system_prompt.txt).
- **Vapi Tool Definitions**: JSON schemas configured in [`vapi/tool_definitions.json`](vapi/tool_definitions.json).
- **Mock Server & Webhook Handler**: Tested implementation in [`mock-server/server.js`](mock-server/server.js).
- **Razorpay Test Mode Integration**: Interactive checkout, order generation, and signature verification.
- **Automated Test Suite**: 30 automated tests validating all tools, edge cases, and endpoints.
- **High-Level Design & Architecture**: Complete design documentation in [`docs/HLD_Document.md`](docs/HLD_Document.md) and [`docs/System_Architecture.png`](docs/System_Architecture.png).
