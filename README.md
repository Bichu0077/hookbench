# Hookbench

**Hookbench** is a full-stack MERN developer workbench for capturing, cryptographically verifying, detecting schema drift in, and replaying incoming webhooks. Built with Node.js 20+, Express 4, MongoDB/Mongoose 8, React 18, and Tailwind CSS, it gives backend engineers real-time visibility into webhook integrations without external tunneling guesswork.

---

## 1. Features & Functionality

- **Live Webhook Ingestion (`POST /ingest/:slug`):**
  - Captures the exact raw byte buffer before JSON parsing so HMAC-SHA256 signatures validate byte-for-byte.
  - Supports `POST`, `PUT`, and `PATCH`, enforces a 256 KB body limit (`413 Payload Too Large`), and rejects paused endpoints with `423 Locked`.
  - Streams new events immediately to connected browser clients via Server-Sent Events (`text/event-stream`) with 25-second heartbeats and automatic backoff reconnection.
- **Constant-Time Cryptographic Verification:**
  - Validates incoming signature headers (both plain `<hex>` and `sha256=<hex>`) using `crypto.timingSafeEqual` without throwing on mismatched digest lengths.
  - Classifies each delivery as `verified`, `invalid`, `missing`, or `not_configured`.
- **Deterministic Schema Drift Engine:**
  - Recursively infers field-path type signatures (`data.object.amount: "number"`, `data.object.items[].sku: "string"`, distinguishing `null`, `array`, `object`, `string`, `number`, `boolean`).
  - Auto-initializes the endpoint baseline on the first valid JSON webhook or lets engineers lock any event as the new canonical baseline (`POST /api/endpoints/:id/baseline`), automatically recalculating historical diffs (`added`, `removed`, `type_changed`).
- **Safe HTTP Replay Engine & Built-in Mock Targets:**
  - Replays captured or edited JSON payloads to downstream URLs with a 5-second `AbortController` timeout, automatic payload re-signing (`resign: true`), `redirect: 'manual'`, and SSRF protection (blocking private RFC1918 networks, link-local ranges, and cloud metadata IPs like `169.254.169.254`).
  - Ships with 4 built-in mock receiver routes (`/api/mock-targets/healthy`, `/slow`, `/flaky`, `/rate-limited`) so retry and latency workflows can be exercised immediately.
- **Built-In Webhook Simulator & One-Click Demo Workspace:**
  - Fires realistic Stripe, Razorpay, GitHub (corrupted signature), drifted payloads, or custom JSON payloads right from the UI.
  - Provides instant demo workspace provisioning (`POST /api/auth/demo`) seeded with realistic endpoints, schema drift examples, invalid signature alerts, and retry delivery logs.
- **Operational Telemetry (`Analytics` View):**
  - Aggregates 24-hour ingestion timelines, verified signature rates, schema drift rates, delivery 2xx rates, P50/P95 replay latencies, and per-endpoint health tables via MongoDB aggregation pipelines.
- **Keyboard-Driven 3-Pane Workbench:**
  - Navigate events with `j`/`k` (or `ArrowDown`/`ArrowUp`), jump to search with `/`, launch replay with `r`, and dismiss drawers/modals with `Escape`.

---

## 2. Technologies Used

| Layer | Stack |
| :--- | :--- |
| **Runtime & Language** | Node.js 20+ (ES Modules, `"type": "module"`), Modern JavaScript (ES2023) |
| **Backend API** | Express 4, Zod (env & request validation), Helmet, CORS, `express-rate-limit` |
| **Database & ODM** | MongoDB 7, Mongoose 8 (compound indexes, aggregation pipelines) |
| **Authentication & Security** | JWT (`jsonwebtoken`), `bcryptjs`, Node `crypto` (`createHmac`, `timingSafeEqual`), SSRF IP/DNS guard |
| **Frontend UI** | React 18, Vite 6, Tailwind CSS 3.4, `lucide-react`, Inter + JetBrains Mono |
| **Testing** | Vitest, Supertest, `mongodb-memory-server`, React Testing Library, `jsdom` |
| **Containerization & Dev** | Docker Compose (`mongo:7`), `concurrently`, `nodemon` |

---

## 3. Application Architecture

### Data Flow Overview

1. **Ingestion & Verification:** External providers (or the built-in Simulator) send requests to `POST /ingest/:slug`. `rawBodyMiddleware` buffers the raw bytes (`<= 256 KB`) prior to `express.json()`. `ingestController` verifies the HMAC-SHA256 signature via `hmacService`, parses JSON safely, runs `schemaDriftService.evaluateDrift` against `Endpoint.baselineSchema`, persists a `WebhookEvent`, and broadcasts it to connected workbench clients through `sseBroker`.
2. **Inspection & Baseline Management:** Authenticated React workbench clients connect to `GET /api/endpoints/:id/stream?token=<jwt>` via `EventSource` and fetch event details / delivery history via `/api/events/:eventId`. Locking a baseline (`POST /api/endpoints/:id/baseline`) updates `Endpoint.baselineSchema` and recomputes diffs across existing events.
3. **Replay & Delivery Auditing:** `POST /api/events/:eventId/replay` validates the target URL against SSRF rules in `replayService`, optionally re-signs modified JSON payloads with the endpoint secret, executes the HTTP request (with a 5s timeout) or resolves internal `/api/mock-targets/*` handlers, and records a full `DeliveryAttempt` (headers, truncated 16 KB body, status, outcome, `latencyMs`).

### Repository Map

```text
hookbench/
├── package.json                  # Root orchestration scripts (dev, test, seed, build)
├── docker-compose.yml            # Local MongoDB 7 service
├── .gitignore
├── README.md
├── server/
│   ├── package.json
│   ├── .env.example
│   ├── vitest.config.js
│   ├── src/
│   │   ├── index.js              # DB bootstrap, HTTP server, graceful shutdown
│   │   ├── app.js                # Express app factory (exported for Supertest)
│   │   ├── config/
│   │   │   ├── env.js            # Zod-validated environment configuration
│   │   │   └── db.js             # Mongoose connection helpers
│   │   ├── models/
│   │   │   ├── User.js
│   │   │   ├── Endpoint.js
│   │   │   ├── WebhookEvent.js
│   │   │   └── DeliveryAttempt.js
│   │   ├── middleware/
│   │   │   ├── auth.js           # Bearer & SSE token JWT verification
│   │   │   ├── validate.js       # Zod params/query/body validator
│   │   │   ├── errorHandler.js   # Centralized AppError/Mongoose/Zod mapper
│   │   │   └── rawBody.js        # Exact raw request buffer capture (256 KB cap)
│   │   ├── services/
│   │   │   ├── hmacService.js
│   │   │   ├── schemaDriftService.js
│   │   │   ├── replayService.js
│   │   │   ├── sseBroker.js
│   │   │   └── simulatorService.js
│   │   ├── controllers/
│   │   │   ├── authController.js
│   │   │   ├── endpointController.js
│   │   │   ├── ingestController.js
│   │   │   ├── eventController.js
│   │   │   ├── analyticsController.js
│   │   │   └── mockTargetController.js
│   │   ├── routes/
│   │   │   ├── authRoutes.js
│   │   │   ├── endpointRoutes.js
│   │   │   ├── ingestRoutes.js
│   │   │   ├── eventRoutes.js
│   │   │   ├── analyticsRoutes.js
│   │   │   └── mockTargetRoutes.js
│   │   ├── scripts/
│   │   │   └── seed.js           # Idempotent demo workspace seeder
│   │   └── utils/
│   │       └── AppError.js
│   └── tests/
│       ├── hmacService.test.js
│       ├── schemaDriftService.test.js
│       └── api.integration.test.js
└── client/
    ├── package.json
    ├── .env.example
    ├── index.html
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.js
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── index.css
        ├── api/client.js
        ├── context/AuthContext.jsx
        ├── hooks/
        │   ├── useEventStream.js
        │   └── useKeyboardNav.js
        ├── components/
        │   ├── Sidebar.jsx
        │   ├── EndpointModal.jsx
        │   ├── EventStreamList.jsx
        │   ├── EventInspector.jsx
        │   ├── JsonViewer.jsx
        │   ├── SchemaDriftDiff.jsx
        │   ├── ReplayDrawer.jsx
        │   ├── SimulatorModal.jsx
        │   ├── AnalyticsView.jsx
        │   ├── StatusBadge.jsx
        │   └── ErrorBoundary.jsx
        ├── pages/
        │   ├── AuthPage.jsx
        │   └── WorkbenchPage.jsx
        └── tests/
            └── SchemaDriftDiff.test.jsx
```

---

## 4. Setup & Installation

### Prerequisites

- **Node.js 20+** and **npm 10+**
- **Docker** (for local MongoDB 7) or a **MongoDB Atlas** cluster URI

### 1. Install Dependencies

From the `hookbench/` root directory:

```bash
npm run install:all
```

*(Or run `npm install` individually inside `hookbench/`, `hookbench/server/`, and `hookbench/client/`.)*

### 2. Configure Environment Variables

Copy the example environment files:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

On Windows PowerShell:

```powershell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

#### Option A: Local MongoDB via Docker Compose

Start MongoDB 7 locally:

```bash
docker compose up -d
```

Keep the default `MONGODB_URI=mongodb://127.0.0.1:27017/hookbench` in `server/.env`.

#### Option B: MongoDB Atlas

1. Create a free M0 cluster in MongoDB Atlas and create a database user.
2. Allow network access for your development IP (or `0.0.0.0/0` for cloud deployments).
3. Set `MONGODB_URI` in `server/.env` to your Atlas SRV connection string:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/hookbench?retryWrites=true&w=majority
   ```
4. For production, set a long random `JWT_SECRET` (minimum 16 characters) and set `ALLOW_LOCAL_REPLAY=false` if localhost forwarding is not desired.

---

## 5. Running the Application & Automated Tests

### Seed the Demo Workspace (Optional)

Populate the idempotent demo account (`demo@hookbench.dev` / `HookbenchDemo2026!`) from the CLI:

```bash
npm run seed
```

*(You can also click **Open Seeded Demo Workspace** directly on the login page to seed and sign in automatically.)*

### Start Development Servers

Run both the Express API (`http://localhost:4000`) and Vite React client (`http://localhost:5173`):

```bash
npm run dev
```

### Run Automated Tests

Run all server unit/integration tests and client component tests:

```bash
npm test
```

Or run them individually:

```bash
npm --prefix server test
npm --prefix client test
```

### Production Frontend Build

```bash
npm run build
```

---

## 6. Screenshots & Demo

- **Workbench (3-Pane Live Stream & Inspector):**
  ![workbench](image.png)
- **Schema Drift Diff View:**
  ![alt text](image-1.png)
- **Analytics Overview:**
  ![alt text](image-2.png)

---


## 7. Known Limitations & Future Improvements

### Known Limitations
- **In-Memory SSE Broker:** `sseBroker.js` maintains open EventSource subscriptions in Node.js process memory, so running multiple API server instances behind a load balancer without sticky sessions would require Redis Pub/Sub synchronization.
- **Fixed Payload Cap & Single-Attempt Replay:** Incoming webhook bodies are capped at 256 KB and response bodies at 16 KB to keep MongoDB document sizes predictable; replays are executed synchronously per user action rather than queued in an automated exponential-backoff retry worker.
- **Flat Path Schema Inference:** `schemaDriftService.js` infers structural JSON types (`string`, `number`, `boolean`, `null`, `array`, `object`) rather than value-level constraints (regex, min/max bounds, or enum sets).

### Future Improvements
- **Redis Pub/Sub SSE Fan-Out & Background Retry Queue:** Support multi-instance horizontal scaling and scheduled dead-letter retry policies (e.g. exponential backoff on `5xx`/`429`).
- **Provider-Specific Signature Schemes:** Add native Stripe `t=...,v1=...` timestamp tolerance checks and Slack `v0=...` signature formats alongside plain hex and `sha256=<hex>`.
- **Schema Export & Alerts:** Export inferred endpoint baselines as JSON Schema / TypeScript interfaces and trigger Slack or email notifications when schema drift or signature failures exceed a threshold.
