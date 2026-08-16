# Kapture Finance — Collections Voicebot HLD

**Project:** Kapture Finance Collections Specialist  
**Role:** AI Delivery Intern — Take-Home Assignment  
**Version:** Final design for the Vapi implementation

---

## 1. Overview

Kapture Finance requires an outbound voice agent that can contact customers with overdue loan EMIs and handle routine collections conversations politely, consistently, and compliantly.

The voicebot, Maya, authenticates the intended customer before disclosing any debt information, understands the customer's intent, records an appropriate outcome through backend tools, and escalates cases that require human intervention.

The implementation uses Vapi for the voice-agent orchestration layer and a lightweight Node.js + Express mock server for tool/webhook execution.

---

## 2. Architecture & Pipeline

### High-level flow

```text
Customer
   |
   v
Telephony / Vapi
   |
   v
STT (Soniox STT RT v5)
   |
   v
Vapi Orchestrator + OpenAI GPT-4.1
   |
   +---- verify_customer ----> Node.js / Express Mock Server
   |
   +---- log_promise_to_pay --> Node.js / Express Mock Server
   |
   +---- send_payment_link --> Node.js / Express Mock Server
   |
   +---- mark_disposition --> Node.js / Express Mock Server
   |
   +---- escalate_to_agent --> Node.js / Express Mock Server
   |
   v
Response generation
   |
   v
TTS (Vapi voice — Elliot v2)
   |
   v
Customer
```

### Backend connectivity

The mock server runs locally during development:

```text
Node.js + Express
       |
       v
localhost:3000/webhook
       |
       v
ngrok HTTPS tunnel
       |
       v
Vapi tool webhook
```

Vapi does not directly access the project folder. The `vapi/` directory stores the final prompt and tool schemas as reproducible project artifacts, while the actual assistant configuration is hosted in Vapi.

---

## 3. Component Choices

| Component | Selected technology | Reason |
| :--- | :--- | :--- |
| Voice orchestration | Vapi | Provides telephony/web-call, agent orchestration and tool calling |
| LLM | OpenAI GPT-4.1 | Strong instruction following and reliable tool-call behavior |
| STT | Soniox STT RT v5 | Real-time transcription with good conversational responsiveness |
| TTS | Vapi Elliot v2 | Natural voice suitable for conversational calls |
| Backend | Node.js + Express | Lightweight HTTP webhook for mocked tool execution |
| Public webhook | ngrok | Exposes the local mock server through HTTPS during development |
| Datastore | Mock/in-memory responses for assignment | Keeps the take-home implementation simple and reproducible |

The assignment mentions GPT-4o/GPT-4o-mini as examples; the deployed implementation uses GPT-4.1 and documents the actual configuration rather than claiming a different model.

---

## 4. Latency Budget

The target from the assignment is a total round-trip latency below approximately 1.2 seconds.

| Hop | Target budget |
| :--- | :--- |
| Network / telephony overhead | ~200 ms |
| STT | ~200 ms |
| LLM first byte | ~400 ms |
| TTS synthesis | ~300 ms |
| **Target total** | **< 1.2 s** |

The current Vapi dashboard reports an estimated end-to-end latency of approximately 1.53 seconds for the selected configuration. This is above the target, so it is treated as an optimization item rather than hidden.

Potential improvements include faster model/preset selection, streaming STT/TTS, shorter prompts, concise responses, and reducing unnecessary tool round-trips.

---

## 5. Conversation State Machine

Authentication is state-enforced rather than left entirely to prompt discretion.

```text
INIT
  |
  v
AUTH_PENDING
  |
  +---- verification failed ----> AUTH_PENDING
  |
  +---- wrong person -----------> CALL_END
  |
  +---- verified ---------------> AUTHENTICATED
                                      |
                                      v
                                DEBT DISCLOSURE
                                      |
                                      v
                                  NEGOTIATION
                         /       /       |       \
                        /       /        |        \
                      PTP   ALREADY   DISPUTE   HARDSHIP
                       |      PAID       |         |
                       v        |        v         v
                  PTP LOG       |    ESCALATE   ESCALATE
                       |        |
                       v        v
                 PAYMENT LINK / DISPOSITION
                           |
                           v
                       CALL_END
```

### State locks

- **AUTH_PENDING**: No debt amount, overdue status, loan type, or other sensitive financial information may be disclosed. Customer must be verified successfully before financial disclosure.
- **AUTHENTICATED**: Debt-related information may be discussed within the permitted conversation scope. Customer intent can be processed.
- **NEGOTIATION**: Agent can discuss payment commitment, payment-link delivery, hardship, disputes, or escalation.
- **CALL_END**: Final disposition must be recorded whenever applicable. Agent ends politely and does not continue after a clear do-not-call or end-call request.

---

## 6. Intents & Entities

### Supported intents
- Will pay / Promise to Pay (PTP)
- Cannot pay / Financial hardship
- Already paid
- Dispute amount
- Wrong person
- Callback request
- Hostile / abusive caller
- Do not call
- No response / voicemail
- Payment-link request
- Human-agent escalation

### Important entities
- Customer name
- Account ID
- Loan type
- Overdue amount
- Days past due
- PTP date
- PTP amount
- Preferred payment channel
- Dispute reason
- Escalation reason
- Disposition status

The agent must only use values supplied by the conversation context or backend response and must not invent account, payment, appointment, pricing, or availability information.

---

## 7. Tools / API Calls

All tools are exposed through the shared mock webhook endpoint.

### `verify_customer`
**Purpose:** Authenticate the intended customer before financial disclosure.

Example input:
```json
{
  "account_id": "ACC-88392",
  "verification_code": "1234"
}
```

Example output:
```json
{
  "verified": true,
  "account_id": "ACC-88392",
  "message": "Customer identity successfully verified."
}
```

A failed verification keeps the conversation in the authentication state.

---

### `log_promise_to_pay`
**Purpose:** Record a customer's payment commitment.

Example input:
```json
{
  "account_id": "ACC-88392",
  "ptp_date": "2026-08-14",
  "amount": 8499
}
```

Example output:
```json
{
  "success": true,
  "ptp_id": "PTP-1786469450076-3923",
  "account_id": "ACC-88392",
  "ptp_date": "2026-08-14",
  "amount": 8499
}
```

---

### `send_payment_link`
**Purpose:** Trigger a mocked payment-link delivery through SMS, WhatsApp, or both.

Supported channels:
- `SMS`
- `WhatsApp`
- `BOTH`

The agent must not claim delivery unless the tool returns a successful result.

---

### `mark_disposition`
**Purpose:** Record the final outcome of the conversation.

Supported statuses include:
- `PTP_AGREED`
- `ALREADY_PAID`
- `DISPUTED`
- `HARDSHIP_ESCALATED`
- `WRONG_PERSON`
- `DO_NOT_CALL`
- `NO_RESPONSE`

The tool returns a timestamp for traceability.

---

### `escalate_to_agent`
**Purpose:** Route cases requiring human intervention.

Typical triggers include:
- Unresolved dispute
- Hardship requiring assistance
- Customer explicitly requests an agent
- Complex account issue
- Abusive or sensitive interaction where human handling is appropriate

The agent must not claim that a human has joined the call unless the platform actually confirms the handoff.

---

### `end_sales_call`
**Purpose:** End the conversation cleanly when the customer declines, requests an end, opts out, or the workflow is complete.

---

## 8. Authentication & Data Safety

The primary privacy control is verification before disclosure.

The agent begins with identity confirmation without revealing the reason for the call in a way that exposes financial information to an unintended recipient.

Before successful verification, the agent must not disclose:
- Overdue amount
- Loan details
- Account debt status
- Payment commitment details
- Other sensitive financial information

If the person answering is not the intended customer, the agent should avoid financial disclosure and end or follow the wrong-person flow.

The backend tool response is treated as the source of truth for verification status.

---

## 9. Compliance & Guardrails

The agent must:
- Identify itself and the company appropriately.
- Confirm it is speaking with the intended person before sensitive disclosure.
- State the purpose of the call after authentication.
- Use a professional, respectful tone.
- Avoid threats, harassment, intimidation, or misleading claims.
- Respect do-not-call requests.
- Avoid financial, legal, or investment advice.
- Never invent account information, pricing, approvals, payment status, or availability.
- Escalate when the issue cannot safely be resolved by the automated workflow.
- End the call when the customer clearly asks to end it.

### Do-not-call
If the customer requests no future calls:
1. Acknowledge the request.
2. Record `DO_NOT_CALL`.
3. Do not continue collections negotiation.
4. End the call politely.

---

## 10. Edge Cases

- **Already paid**: The agent acknowledges the claim, avoids arguing, records `ALREADY_PAID`, and routes to a human when verification or reconciliation is required.
- **Dispute**: The agent listens to the reason for the dispute, avoids asserting unsupported facts, records the appropriate disposition, and escalates when required.
- **Wrong person**: No debt information is disclosed. The agent politely ends the interaction.
- **Hardship**: The agent avoids giving financial advice, records the hardship/escalation outcome, and routes the customer to the appropriate human process.
- **Hostile caller**: The agent remains calm, does not argue, and ends or escalates the interaction when appropriate.
- **No response / voicemail**: No sensitive financial information is left in a voicemail. The outcome can be recorded as `NO_RESPONSE`.
- **Language switch**: The agent can handle English, Hindi, and Hinglish and should follow the customer's current language preference.

---

## 11. Escalation & Disposition

Every completed interaction should produce a meaningful outcome.

Example:
```text
Successful PTP
  -> log_promise_to_pay
  -> mark_disposition(PTP_AGREED)
  -> optionally send_payment_link
  -> end call

Dispute
  -> mark_disposition(DISPUTED)
  -> escalate_to_agent
  -> end/handoff

Already Paid
  -> mark_disposition(ALREADY_PAID)
  -> escalate if reconciliation is required
  -> end call

Do Not Call
  -> mark_disposition(DO_NOT_CALL)
  -> end call
```

The agent must only confirm an action after the corresponding tool has returned a successful response.

---

## 12. Observability

### Important events to log:
- Call ID
- Assistant ID/version
- Start/end timestamps
- Authentication result
- Tool calls and tool results
- Detected intent
- Final disposition
- Escalation reason
- PTP amount/date
- Payment-link channel/result
- Errors and timeouts
- Language used
- Latency measurements

### Metrics
- Call completion rate
- Containment rate
- PTP rate
- PTP amount
- Escalation rate
- Average call duration
- Average response latency
- Tool failure rate
- Drop rate
- Authentication success/failure rate
- Do-not-call rate

These metrics help identify prompt failures, tool failures, latency issues, and problematic conversation paths.

---

## 13. Testing Strategy

The mock server was tested against the primary tool and edge-case workflows.

**Current automated test result:**  
`19 passed, 0 failed`

Covered scenarios include:
- Health endpoint
- Unknown route handling
- Invalid webhook requests
- Successful customer verification
- Failed customer verification
- PTP logging
- SMS payment-link delivery
- WhatsApp payment-link delivery
- Combined payment-link delivery
- Agent escalation
- All required disposition statuses
- Stringified tool-argument parsing

The test suite is intentionally focused on deterministic tool behavior so the voice-agent layer can be evaluated independently.

---

## 14. Deployment / Development Setup

### Local development:
```text
Node.js + Express
       |
       v
localhost:3000
       |
       v
ngrok HTTPS
       |
       v
Vapi
```

The public webhook URL is configured in the Vapi tools.

The current mock backend is intentionally local for the take-home assignment. In production, it would be replaced by authenticated APIs backed by the lender's account, payment, CRM, and disposition systems.

---

## 15. Security Improvements for Production

The mock implementation is not intended to be a production financial system.

Production improvements would include:
- HTTPS-only authenticated backend APIs
- Vapi webhook authentication/signature verification
- Secrets stored in a secure secret manager
- Encryption at rest and in transit
- Role-based access controls
- PII minimization
- Audit logs
- Rate limiting
- Idempotency for payment and PTP operations
- Persistent transactional datastore
- Strict schema validation
- Monitoring and alerting
- Calling-hours enforcement based on applicable policy/regulation
- Formal compliance and legal review

---

## 16. Current Implementation Status

### Completed
- Vapi collections assistant
- GPT-4.1 model configuration
- Soniox STT RT v5
- Elliot v2 voice
- Compliance-focused system prompt
- Customer verification tool
- PTP tool
- Payment-link tool
- Disposition tool
- Escalation tool
- End-call tool
- Node.js/Express mock webhook
- ngrok HTTPS exposure
- Automated mock-server tests
- 19/19 tests passing

### Remaining for final submission
- Final HLD PDF/document
- Architecture diagram
- Final tool JSON artifact
- Final system-prompt artifact
- README
- Live/demo call recording showing:
  - successful PTP path
  - one edge case such as dispute/already-paid/wrong-person
- Final submission folder/email

---

## 17. Design Principle

The implementation intentionally favors a working, testable, and explainable design over unnecessary production complexity.

The key safety invariant is:
> **No financial information is disclosed until the backend confirms successful customer verification.**

This invariant is enforced through the conversation state and tool result, rather than relying only on the language model to remember the rule.
