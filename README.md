# FundiLink

> **The Shopify for the Informal Manufacturing Sector**
>
> A USSD & SMS Micro-ERP for Jua Kali artisans — no smartphone, no internet required.

---

## Why FundiLink

Jua Kali artisans — welders, furniture makers, and fabricators — are the backbone of African manufacturing. Yet they operate entirely offline, leaving them with:

- No way to track bulk orders or customer commitments
- No notification system for material deliveries
- No record of daily production or stock

FundiLink solves this by bringing enterprise-level order and stock management to any basic feature phone using Africa's Talking USSD, SMS, and Airtime APIs.

---

## How It Works

A workshop owner dials `*384*91998#` on any phone. No app download. No email. No internet.

```
Artisan dials *384*91998#
       │
       ▼
  New user? ──Yes──► Register workshop name + location + PIN
       │                        │
       No                       ▼
       │               Welcome SMS sent ──► Supplier notifications
       ▼
  Enter PIN ──► Main Menu
       │
       ├─ 1. Log Production  (item, qty → streak counter → airtime reward at milestones)
       ├─ 2. Orders          (new → customer gets SMS confirmation; complete → pickup SMS)
       ├─ 3. Request Materials (supplier alert via SMS shortcode)
       ├─ 4. Send Promo SMS  (blast past customers automatically)
       └─ 0. My Account      (plan, streak, order count)
```

### Africa's Talking APIs used

| API     | Role in FundiLink |
|---------|-------------------|
| **USSD** | Primary interface — the entire workshop dashboard lives here |
| **SMS** | Order confirmations, supplier alerts, promo blasts, airtime reward notifications |
| **Airtime** | Gamification — reward artisans with airtime for logging streaks and order milestones |

### Airtime reward milestones

| Milestone | Reward |
|-----------|--------|
| 5-day logging streak | KES 5 |
| 10 orders managed | KES 10 |
| 25-day logging streak | KES 20 |
| 50 orders managed | KES 30 |

---

## Architecture

```
Africa's Talking
    │  POST /ussd        (USSD session)
    │  POST /sms/callback (inbound supplier SMS)
    ▼
NestJS Backend (TypeScript)
    ├── UssdModule    — stateless text-parsing state machine
    ├── TenantModule  — multi-tenant registry (one row per workshop)
    ├── WorkshopModule— orders, production logs, material requests
    ├── SmsModule     — AT SMS API wrapper + inbound relay
    ├── AirtimeModule — milestone engine + AT Airtime API
    └── PrismaModule  — PostgreSQL via Prisma ORM
          │
          ▼
    PostgreSQL
    ├── Tenant
    ├── Order
    ├── ProductionLog
    ├── MaterialRequest
    └── AirtimeReward
```

---

## Prerequisites

| Tool | Minimum version |
|------|----------------|
| Node.js | 20 |
| pnpm | 9 |
| PostgreSQL | 15 (or Docker) |
| Africa's Talking account | sandbox at [sandbox.africastalking.com](https://sandbox.africastalking.com) |

---

## Quick Start (local)

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd fundilink/backend
```

### 2. Install dependencies

```bash
pnpm install
```

`postinstall` automatically runs `prisma generate` to build the Prisma client.

### 3. Configure environment

```bash
cp .env.example .env
```

Open `.env` and fill in the required values — see [Environment variables](#environment-variables).

### 4. Set up the database

Create the `fundilink` database in your local PostgreSQL instance, then run migrations:

```bash
pnpm prisma:migrate
# When prompted for a migration name, enter: init
```

### 5. Start the development server

```bash
pnpm start:dev
```

The startup log confirms active configuration:

```
FundiLink backend listening on port 3000
AT environment : sandbox
AT username    : sandbox
AT API key     : atsk...xxxx (52 chars)
USSD code      : *384*91998#
USSD callback  : https://<your-ngrok>.ngrok-free.app/ussd
```

---

## Environment Variables

Copy `.env.example` to `.env` and set these values:

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `PORT` | — | Server port (default: `3000`) |
| `AT_ENVIRONMENT` | — | `sandbox` or `live` (default: `sandbox`) |
| `AT_USERNAME` | ✅ | AT app username (`sandbox` for sandbox) |
| `AT_API_KEY` | ✅ | AT API key from the sandbox or live dashboard |
| `AT_USSD_CODE` | — | Your registered service code (default: `*384*91998#`) |
| `AT_CURRENCY` | — | ISO 4217 code for airtime rewards (default: `KES`) |
| `AT_SENDER_ID` | — | Registered SMS sender ID (optional, ignored in sandbox) |
| `NGROK_URL` | — | Public ngrok URL for AT callbacks during local dev |

---

## Africa's Talking Dashboard Setup

### USSD callback

1. Log in to [sandbox.africastalking.com](https://sandbox.africastalking.com).
2. Go to **USSD** → **Service Codes** → channel **91998**.
3. Set **Callback URL** to: `https://<your-ngrok-url>/ussd`

### SMS callback (inbound)

1. Go to **SMS** → **SMS Callback URL**.
2. Set the URL to: `https://<your-ngrok-url>/sms/callback`

This allows suppliers to reply to material request notifications and have their message automatically forwarded to the artisan.

---

## Running with Docker

Docker Compose spins up the backend and a PostgreSQL database together with a single command.

### Start the stack

```bash
# Copy and fill in your AT credentials
cp .env.example .env
nano .env

# Build and start
docker compose up --build
```

The app container automatically runs `prisma migrate deploy` before starting, so the database schema is always up to date.

### Stop the stack

```bash
docker compose down
```

To also delete the database volume (data will be lost):

```bash
docker compose down -v
```

### Useful Docker commands

```bash
# View live logs
docker compose logs -f app

# Open a shell inside the app container
docker compose exec app sh

# Run a Prisma migration after a schema change
docker compose exec app npx prisma migrate deploy

# Open Prisma Studio (local dev only — requires port 5555)
docker compose exec app npx prisma studio
```

---

## API Reference

### `POST /ussd`

Africa's Talking USSD callback. Receives and responds to USSD sessions.

**Content-Type:** `application/x-www-form-urlencoded`

| Field | Description |
|-------|-------------|
| `sessionId` | Unique session identifier from AT |
| `serviceCode` | The dialed shortcode (e.g., `*384*91998#`) |
| `phoneNumber` | Caller's E.164 phone number |
| `text` | Accumulated user inputs, `*`-delimited |

**Response:** Plain text — either `CON <prompt>` (continue) or `END <message>` (close session).

### `POST /sms/callback`

Africa's Talking inbound SMS callback. Forwards supplier replies to artisans with recent material requests.

**Content-Type:** `application/x-www-form-urlencoded`

| Field | Description |
|-------|-------------|
| `from` | Sender's E.164 phone number |
| `to` | Your shortcode |
| `text` | SMS body |
| `id` | AT message ID |
| `date` | Timestamp |

**Response:** `200 OK` with empty body.

---

## Testing

### AT simulator

1. Open the [AT simulator](https://developers.africastalking.com/simulator).
2. Enter a sandbox phone number (e.g., `+254712345678`).
3. Dial `*384*91998#`.
4. Navigate the menus interactively.

### curl smoke tests

```bash
BASE=https://<your-ngrok-url>
PHONE=%2B254712345678
SC=*384*91998%23

# New user — onboarding step 1
curl -s -X POST $BASE/ussd -d "sessionId=s1&phoneNumber=$PHONE&serviceCode=$SC&text="

# Complete registration
curl -s -X POST $BASE/ussd -d "sessionId=s1&phoneNumber=$PHONE&serviceCode=$SC&text=Kamau+Welding*Gikomba*1234*1234"

# Login + log production (3x Steel gate)
curl -s -X POST $BASE/ussd -d "sessionId=s2&phoneNumber=$PHONE&serviceCode=$SC&text=1234*1*Steel+gate*3"

# Simulate a supplier inbound SMS
curl -s -X POST $BASE/sms/callback \
  -d "from=%2B254700000001&to=20880&text=I+have+50kg+steel+rods.+Call+0711222333.&id=msg-001&date=2026-08-26+12:00:00"
```

---

## Project Structure

```
backend/
├── prisma/
│   ├── schema.prisma       # Database schema (Tenant, Order, ProductionLog, …)
│   └── migrations/         # Auto-generated migration history
├── src/
│   ├── airtime/            # AT Airtime API + milestone reward engine
│   ├── common/
│   │   ├── config/         # at.config.ts — sandbox/live URL resolver
│   │   ├── context/        # TenantContext — CLS-based request-scoped tenant
│   │   ├── interfaces/     # Shared type re-exports (Prisma-generated)
│   │   └── utils/          # phone.util.ts — E.164 normalizer
│   ├── prisma/             # PrismaService + PrismaModule (@Global)
│   ├── sms/                # AT SMS API wrapper + POST /sms/callback
│   ├── tenant/             # Multi-tenant registry — registration, auth, metrics
│   ├── ussd/               # USSD state machine — POST /ussd
│   └── workshop/           # Orders, production logs, material requests
├── .env.example            # Environment variable template
├── docker-compose.yml      # Production stack (app + PostgreSQL)
├── Dockerfile              # Multi-stage production image
└── prisma7.config.ts       # Prisma 7 configuration
```

---

## Database Maintenance

### Apply schema changes

After editing `prisma/schema.prisma`:

```bash
# Local
pnpm prisma:migrate
# Enter a name like: add_customer_table

# Docker
docker compose exec app npx prisma migrate deploy
```

### Inspect data

```bash
# Local (opens browser at http://localhost:5555)
pnpm prisma:studio

# Docker
docker compose exec app npx prisma studio --port 5555
```

### Reset the database (destructive)

```bash
# Local — drops and recreates all tables
npx prisma migrate reset

# Docker
docker compose exec app npx prisma migrate reset
```

---

## Roadmap

- [ ] Argon2 PIN hashing (scaffolded — `argon2` is in `package.json`)
- [ ] M-Pesa Daraja STK push for KES 10/day subscription deduction
- [ ] Inbound SMS reference codes (link supplier replies to specific material requests)
- [ ] Persistent customer registry (currently derived from order history)
- [ ] Multi-country support (UGX, TZS currency codes)
- [ ] Admin REST API for tenant management

---

## Built for

**Africa's Talking Manufacturing Solutions Hackathon**

APIs: USSD · SMS · Airtime
