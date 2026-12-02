<p align="center">
  <img src="./savvy-final-frontend/assets/logo-mark.png" alt="Savvy logo" width="88" />
</p>

<h1 align="center">Savvy</h1>
<p align="center"><strong>Your kitchen, in good hands.</strong></p>
<p align="center">
  An AI-powered food and household companion that helps you order thoughtfully, shop smarter, cook with what you have, and split shared costs.
</p>
<p align="center"><strong>Built for the Swiggy Food For Thought Challenge</strong></p>
<p align="center">
  <img src="https://img.shields.io/badge/Expo-SDK%2058-4630EB?logo=expo" alt="Expo SDK 58" />
  <img src="https://img.shields.io/badge/React%20Native-0.88-20232A?logo=react" alt="React Native 0.88" />
  <img src="https://img.shields.io/badge/Backend-Express-222222?logo=express" alt="Express backend" />
  <img src="https://img.shields.io/badge/Database-Supabase-3ECF8E?logo=supabase&logoColor=white" alt="Supabase PostgreSQL" />
  <img src="https://img.shields.io/badge/AI-Groq%20%2B%20Gemini-FF6428" alt="Groq and Gemini AI" />
</p>

<table align="center">
  <tr>
    <td align="center"><strong>🍽️ Choose well</strong><br />Voice and chat ordering, ranked by value</td>
    <td align="center"><strong>🧺 Waste less</strong><br />Shared pantry and recipe cross-checks</td>
    <td align="center"><strong>🤝 Share fairly</strong><br />Household invites and bill splitting</td>
  </tr>
</table>

---

## Table of Contents

- [Problem & Solution](#problem--solution)
- [Core Features](#core-features)
- [System Architecture](#system-architecture)
- [Key Workflows & Diagrams](#key-workflows--diagrams)
  - [1. AI & Voice Intent → Value-Ranked Ordering](#1-ai--voice-intent--value-ranked-ordering)
  - [2. Recipe → Smart Pantry Cross-Check → Instamart Cart](#2-recipe--smart-pantry-cross-check--instamart-cart)
  - [3. Swiggy OAuth 2.0 PKCE & MCP Protocol](#3-swiggy-oauth-20-pkce--mcp-protocol)
  - [4. Automated Background Intelligence (Cron Jobs)](#4-automated-background-intelligence-cron-jobs)
- [Multi-Model Free AI Routing](#multi-model-free-ai-routing)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [API Endpoints](#api-endpoints)
- [Database Schema (16 Tables)](#database-schema-16-tables)
- [Local Development Setup](#local-development-setup)
- [Cloud Deployment Guide](#cloud-deployment-guide)

---

## Problem & Solution

Students and young working adults living in shared flats juggle multiple daily friction points:
- **Decision fatigue & budget overspending** when browsing hundreds of food options.
- **Duplicate grocery orders** because nobody knows what is already in the shared kitchen pantry.
- **Missed bank/UPI offers** and manual roommate bill splitting after group orders.
- **Order-out streaks** without gentle prompts to cook simple meals with ingredients already at home.

**Savvy** solves this in a single assistant layered over Swiggy's **Food**, **Instamart**, and **Dineout** MCP services.

> **The idea:** connect what you want to eat with what you already have, what you can afford, and who you share a kitchen with.

---

## Core Features

| Feature | Description |
|---|---|
| **AI Chat Ordering** | Handles natural-language cravings; when the user has not chosen, it asks whether to order or cook. Explicit order requests are ranked by **Value Score** = `(rating × portion_proxy) / price`. |
| **Voice-to-Order** | Record voice directly in the app; audio is transcribed via **Groq Whisper (`whisper-large-v3-turbo`)** (with Gemini audio fallback) and follows the same order-or-cook choice flow. |
| **Recipe → Instamart Cart** | Ask the Order Assistant about a dish to preview its ingredients and quick method first. Confirm to review pantry matches and missing groceries; items are added only after a separate cart confirmation. |
| **Smart Household Pantry** | Shared inventory with stock and expiry tracking, AI meal suggestions grounded in available ingredients, recipe cross-checks, and one-tap **Auto-Refill**. |
| **Shared Shopping List** | Assign groceries to household members, mark purchases, and avoid duplicate open items. Recipe ingredients can be added in one step. |
| **Live Offer & Payment Optimizer** | Evaluates available Swiggy coupons against your preferred payment method (UPI, Credit Card, Debit Card, Wallet) to calculate exact rupee savings. |
| **Roommate Bill Splitter + QR Invite** | Choose solo or shared-household setup at sign-up, or create/join later from Profile. Invite members by code / camera QR scan and split shared order totals proportionally after discounts. |
| **Health Mode & Home-Cook Nudges** | Tracks consecutive outside-food order streaks and generates encouraging cooking suggestions using items currently in your pantry. |
| **Dineout Discovery** | Search by area/city and cuisine, then filter by budget per person, rating, and provider-supplied distance. |
| **Proactive Push Alerts** | Scheduled background jobs check for 10%+ Instamart price drops, new offers at regular restaurants, and low-stock pantry items via Expo Push API. |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Inputs["Everyday inputs"]
        Voice["Voice or text"]
        Context["Budget and preferences"]
        Kitchen["Pantry and recipes"]
        Household["Roommates and shared orders"]
    end

    subgraph App["Savvy mobile app"]
        UI["A calm, quick-to-use dashboard"]
        Store["Zustand state and demo fallback"]
        Secure["SecureStore session"]
        Media["Camera and audio capture"]
        UI --> Store
        UI --> Secure
        UI --> Media
    end

    subgraph Intelligence["AI and decision modules"]
        API["Express API\nJWT auth and rate limits"]
        Router["Intent and model router\nGroq, Gemini, local fallback"]
        Modules["Pantry · Recipe · Offers · Health"]
        Cron["Scheduled price, offer and pantry checks"]
        API --> Router --> Modules
    end

    subgraph Integrations["Connected services"]
        MCP["Swiggy MCP"]
        Food["Food"]
        Instamart["Instamart"]
        Dineout["Dineout"]
        MCP --> Food
        MCP --> Instamart
        MCP --> Dineout
        Models["Groq Whisper and LLMs\nGoogle Gemini"]
        Push["Expo Push API"]
    end

    subgraph Data["Supabase data layer"]
        DB[("PostgreSQL\nOrders · Pantry · Preferences\nAI sessions · Household")]
    end

    subgraph Outcomes["Useful outcomes"]
        Review["Review before ordering"]
        Value["Relevant carts and recipes"]
        Savings["Savings and fair splits"]
        Alerts["Timely pantry and offer alerts"]
    end

    Voice --> UI
    Context --> UI
    Kitchen --> UI
    Household --> UI
    Secure --> API
    Media --> API
    Router --> Models
    Modules --> MCP
    API --> DB
    Modules --> DB
    Cron --> DB
    Cron --> Push
    Modules --> Review
    Modules --> Value
    Modules --> Savings
    Push --> Alerts

    classDef inputs fill:#F4F6F9,stroke:#D5DCE7,color:#101B2D
    classDef app fill:#FFFFFF,stroke:#AEBBD0,color:#101B2D
    classDef ai fill:#FFF0EA,stroke:#FF9A75,color:#612B1C
    classDef integrations fill:#EFF6FF,stroke:#A8C7F0,color:#173B69
    classDef data fill:#EAF8F1,stroke:#8BD3AB,color:#155A3A
    classDef outcomes fill:#FFF8ED,stroke:#E9C98A,color:#634810
    class Voice,Context,Kitchen,Household inputs
    class UI,Store,Secure,Media app
    class API,Router,Modules,Cron ai
    class MCP,Food,Instamart,Dineout,Models,Push integrations
    class DB data
    class Review,Value,Savings,Alerts outcomes
```

---

## Key Workflows & Diagrams

### 1. AI & Voice Intent → Value-Ranked Ordering

```mermaid
sequenceDiagram
    actor User
    participant App as Mobile App (AI / Voice)
    participant API as Express (/api/v1/ai)
    participant AI as AI Router (Groq / Gemini)
    participant Swiggy as Swiggy MCP / Mock
    participant DB as Supabase Postgres

    alt Voice Input
        User->>App: Records audio order
        App->>API: POST /ai/transcribe (base64 audio)
        API->>AI: Groq Whisper v3 Turbo (Gemini fallback)
        AI-->>API: Transcribed text
        API-->>App: { text }
    end

    User->>App: Sends query ("Biryani under ₹200")
    App->>API: POST /ai/intent (message, session_id)
    API->>DB: Load ai_sessions history
    API->>AI: detectIntent() -> structured JSON
    AI-->>API: { intent, budget_inr, dish, dietary, spice_level }

    alt order_food
        API->>Swiggy: search_restaurants(query, dietary, budget)
        Swiggy-->>API: Restaurant items
        API->>API: scoreAndRank() -> top 3 by value_score
    else order_grocery
        API->>Swiggy: search_products(keywords)
    else dineout
        API->>Swiggy: dineout/search_restaurants(query)
    else check_offers
        API->>Swiggy: fetch_food_coupons()
    end

    API->>DB: Save conversation turn in ai_sessions
    API-->>App: { session_id, intent, results, coupons }
```

### 2. Recipe → Smart Pantry Cross-Check → Instamart Cart

```mermaid
flowchart LR
    A["User asks Order Assistant\nabout a dish"] --> B["POST /api/v1/ai/intent"]
    B --> C["AI returns ingredient list\nand quick cooking method"]
    C --> D["Show recipe preview\nand wait for user confirmation"]
    D -->|User says OK| E["Open Recipe → Cart"]
    E --> F["POST /api/v1/recipe/parse"]
    F --> G["Check pantry and find\nmatching missing groceries"]
    G --> H["Show pantry matches\nand cart preview"]
    H -->|User taps Add| I["POST /api/v1/recipe/cart\n(clear + update Instamart cart)"]
```

### 3. Swiggy OAuth 2.0 PKCE & MCP Protocol

```mermaid
sequenceDiagram
    participant App as Savvy App
    participant API as Savvy Backend
    participant DB as Supabase Postgres (oauth_pkce / users)
    participant SwiggyAuth as auth.swiggy.com
    participant SwiggyMCP as mcp.swiggy.com

    App->>API: GET /api/v1/swiggy/auth-url
    API->>API: Generate PKCE verifier, challenge & state
    API->>DB: Store (state, code_verifier, user_id)
    API-->>App: { url, state }
    App->>SwiggyAuth: User authorizes via WebBrowser
    SwiggyAuth-->>App: Redirect savvy://swiggy-callback?code=...&state=...
    App->>API: POST /api/v1/swiggy/callback
    API->>DB: Verify state & 10-min TTL
    API->>SwiggyAuth: POST /oauth/token (code + code_verifier)
    SwiggyAuth-->>API: { access_token, expires_in }
    API->>DB: Save encrypted/stored token on users row
    Note over API,SwiggyMCP: When MCP credentials are absent, Swiggy service\nseamlessly falls back to curated mock data.
```

### 4. Automated Background Intelligence (Cron Jobs)

```mermaid
flowchart TB
    C1["2:00 AM IST — Price Drop Check"] --> Q1["Scan user_frequent_items"] --> S1["Fetch current Instamart price\n& log to price_history"] --> N1{"Drop >= 10%?"}
    N1 -- Yes --> P1["Save notifications_log\n& send Expo Push"]

    C2["Every 4 Hours — Offer Alerts"] --> Q2["Scan user_regular_places\n(last 30 days)"] --> S2["Fetch coupons from Swiggy MCP"] --> N2{"Unseen in\nseen_offers?"}
    N2 -- Yes --> P2["Mark seen & send Expo Push"]

    C3["9:00 AM IST — Pantry Depletion"] --> Q3["Find pantry_items where\ncurrent_qty / total_qty <= threshold"] --> P3["Notify all household_members\nvia Expo Push"]
```

---

## Multi-Model Free AI Routing

Savvy routes each AI task to the strongest free model for that workload and automatically fails over across providers so the app stays responsive even under free-tier rate limits:

| Task | Primary Model | Fallback Chain | Why This Combination |
|---|---|---|---|
| **Voice Transcription** | Groq `whisper-large-v3-turbo` | Gemini `gemini-2.5-flash` (inline audio) | Fast, accurate multilingual transcription for Indian dish names and Hinglish queries. |
| **Intent Detection** | Groq `openai/gpt-oss-20b` (`json_object`) | Groq `openai/gpt-oss-120b` → Gemini `3.5-flash-lite` / `2.5-flash` → Local Heuristic | Sub-second structured JSON extraction (`intent`, `budget_inr`, `dietary`, `spice_level`). |
| **Recipe Parsing** | Google `gemini-2.5-flash` (`application/json`) | Gemini `3.5-flash-lite` → Groq `openai/gpt-oss-120b` → `qwen/qwen3.8-27b` → Local Fallback | Rich understanding of Indian kitchen ingredients and portion scaling. |
| **Chat & Health Nudges** | Groq `openai/gpt-oss-120b` / `20b` | Gemini `3.5-flash-lite` → `2.5-flash` → Local Fallback | Crisp 1–2 sentence conversational guidance. |

---

## Tech Stack

- **Frontend**: React Native (`0.88.1`), Expo SDK `58`, TypeScript, React Navigation v7, Zustand v5, Axios, `expo-audio`, `expo-camera`, `expo-secure-store`, `expo-notifications`, `expo-local-authentication`
- **Backend**: Node.js (`>=18`), Express 4, `pg` (node-postgres), `jsonwebtoken`, `bcryptjs`, `node-cron`, `helmet`, `express-rate-limit`, `winston`, `morgan`
- **AI Providers**: Groq REST API (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, `whisper-large-v3-turbo`) + Google Gemini API (`gemini-2.5-flash`, `gemini-3.5-flash-lite`)
- **Integrations**: Swiggy MCP (`food`, `im`, `dineout` via JSON-RPC 2.0 + OAuth 2.0 PKCE), Expo Push API
- **Database**: Supabase PostgreSQL (via Supavisor Connection Pooler + SSL) or local PostgreSQL

---

## Project Structure

```text
Savvy/
├── README.md
├── .gitignore
├── savvy-final-backend/
│   ├── Dockerfile
│   ├── package.json
│   ├── .env.example
│   └── src/
│       ├── index.js                # Express app, middleware, migration & cron boot
│       ├── ai/index.js             # Multi-model AI router (Groq + Gemini + fallback)
│       ├── jobs/index.js           # Cron jobs (price drop, offers, pantry depletion)
│       ├── middleware/auth.js      # JWT authentication guard
│       ├── models/
│       │   ├── db.js               # PostgreSQL pool (Supabase DATABASE_URL + SSL)
│       │   └── migrate.js          # Idempotent schema creation (16 tables)
│       ├── routes/                 # auth, user, order, pantry, recipe, household, dineout, offer, alert, ai, swiggy
│       ├── services/
│       │   ├── swiggy.js           # Swiggy MCP JSON-RPC 2.0 client + mock fallback
│       │   └── notifications.js    # Expo Push notification sender
│       └── utils/logger.js         # Winston console + file logger
└── savvy-final-frontend/
    ├── App.tsx
    ├── app.json
    ├── package.json
    └── src/
        ├── constants/theme.ts
        ├── navigation/             # RootNavigator, MainLayout (pill navigation)
        ├── screens/                # auth, home, ai, voice, recipe, pantry, offers, dineout, split, profile
        ├── services/               # api, authService, aiService, instamartService, pantryService, swiggyAuthService
        ├── store/index.ts          # Zustand store with resilient fallback data
        └── types/index.ts
```

---

## API Endpoints

Base prefix: `/api/v1` (plus `GET /health` and `GET /health/ready`)

| Group | Endpoints | Purpose |
|---|---|---|
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh` | JWT registration, login, session refresh |
| **User** | `GET /user/me`, `PATCH /user/me`, `PUT /user/me`, `PATCH /user/push-token` | Profile, Health Mode, dietary/payment prefs, push token |
| **AI** | `POST /ai/intent`, `POST /ai/chat`, `POST /ai/nudge`, `POST /ai/transcribe` | Intent routing + Swiggy search, chat, health nudge, voice STT |
| **Recipe** | `POST /recipe/parse`, `POST /recipe/cart` | Parse dish ingredients vs non-expired pantry stock; push missing items to Instamart |
| **Pantry** | `GET /pantry`, `POST /pantry`, `PUT /pantry/:id`, `DELETE /pantry/:id`, `POST /pantry/meal-suggestions`, `GET /pantry/low-stock`, `POST /pantry/sync-order`, `GET /pantry/goto-items`, `POST /pantry/auto-refill` | Pantry CRUD, expiry-aware AI meal ideas, Swiggy go-to items, auto-refill |
| **Orders** | `POST /order`, `GET /order/history`, `GET /order/:id`, `POST /order/:id/split`, `PATCH /order/:id/status` | Order recording, history, proportional roommate bill splitting |
| **Household** | `POST /household`, `POST /household/join`, `GET /household`, `GET /household/splits`, `GET /household/members`, `/household/shopping-list` CRUD | Flat creation, invites, bill splits, assigned shared groceries |
| **Dineout** | `POST /dineout/search` | Search by location/cuisine and filter by budget, rating, and available distance data |
| **Offers** | `POST /offer/best`, `GET /offer/available` | Best coupon calculator matched to user payment mode |
| **Alerts** | `GET /alert/notifications` | User push/alert history |
| **Swiggy** | `GET /swiggy/auth-url`, `POST /swiggy/callback`, `GET /swiggy/status`, `POST /swiggy/disconnect` | OAuth 2.0 PKCE connection to Swiggy MCP |

---

## Database Schema (16 Tables)

Auto-created on startup via `src/models/migrate.js`:
- **Core**: `users`, `households`, `household_members`, `household_shopping_items`
- **Pantry & Recipes**: `pantry_items` (including optional expiry date), `recipes`, `price_history`
- **Orders & Splitting**: `orders`, `order_items`, `order_splits`
- **Personalization & Alerts**: `user_frequent_items`, `user_regular_places`, `seen_offers`, `notifications_log`
- **AI & OAuth**: `ai_sessions`, `oauth_pkce`

---

## Local Development Setup

### 1. Backend
```powershell
cd savvy-final-backend
npm install
copy .env.example .env
# Fill in DATABASE_URL (Supabase Pooler URI), JWT_SECRET, GROQ_API_KEY, GOOGLE_API_KEY
npm run dev
```
Verify health check: `http://localhost:3000/health`

The backend connects to Supabase PostgreSQL with `DATABASE_URL`; Supabase publishable and secret API keys are not database connection credentials. The app currently uses its own JWT authentication rather than Supabase Auth. If Node reports an untrusted Supabase certificate chain, download the project CA from **Database Settings → SSL Configuration** and set its local file path as `DB_SSL_CA_PATH`; certificate verification remains enabled. If any credential has been shared publicly or in chat, revoke it and use a replacement only in the ignored local `.env` file. Never put a Supabase secret/service-role key in the mobile app or repository.

### 2. Frontend (Expo Go / Emulator)
```powershell
cd savvy-final-frontend
npm install
# Set EXPO_PUBLIC_API_URL in .env:
#   Android Emulator: http://10.0.2.2:3000
#   Physical Phone:   http://<YOUR_LAN_IP>:3000
npm start
```

Use an Expo Go build compatible with SDK 58. On Android, install it from the [official Expo SDK 58 download page](https://expo.dev/go?sdkVersion=58&platform=android&device=true) if the Play Store version reports an SDK mismatch.

---

## Cloud Deployment Guide

### Current deployment status
- **Backend:** Deployed on Render at [`https://savvy-u3i0.onrender.com`](https://savvy-u3i0.onrender.com). `/health` is healthy and `/health/ready` confirms the Supabase database connection. The API root `/` intentionally returns `404`; it is not a website.
- **Android preview:** The EAS preview APK has been installed and verified on a physical Android device.
- **Expo:** The `suchir/savvy` EAS project is linked, and `EXPO_PUBLIC_API_URL` is configured for the `preview` and `production` environments.
- **Still pending:** Production Android build and store submission. Browser-based access is not currently deployed; the app targets iOS and Android.
- **Authentication:** Email and password are available. Google and Apple sign-in currently show a “Coming soon” message.

### 1. Supabase Database Setup
1. Create a project on [Supabase](https://supabase.com).
2. Open **Project Settings → Database → Connection string → URI** and choose **Session Pooler** (IPv4-compatible for Render/Railway).
3. Copy the URI into `DATABASE_URL` and set `DB_SSL=true`.
4. All 16 tables and indexes are auto-created on backend startup via `src/models/migrate.js`.

### 2. Deploy Backend (Render)
1. Create a web service from the GitHub repository, with the service root set to `savvy-final-backend/` and the included `Dockerfile` as its runtime.
2. Set `NODE_ENV=production`, `DB_SSL=true`, and `DATABASE_URL` to the Supabase Session Pooler URI with TLS required. Also set `JWT_SECRET` to a new random value and add `GROQ_API_KEY` and `GOOGLE_API_KEY` for live AI features.
3. Add `SWIGGY_CLIENT_ID` and `SWIGGY_CLIENT_SECRET` only if Swiggy has issued credentials. `CORS_ORIGINS` is only needed for browser-based clients; native mobile requests do not need it.
4. Deploy the `main` branch and wait for startup migrations to finish. Confirm `https://<your-backend-domain>/health` returns `{"status":"ok",...}` and `/health/ready` returns `{"status":"ready","database":"connected"}`.

If Supabase TLS verification reports a self-signed certificate, add the Supabase CA certificate as a Render Secret File (for example, `supabase-ca.crt`) and set `DB_SSL_CA_PATH=/etc/secrets/supabase-ca.crt`. Keep certificate verification enabled.

Keep all backend secrets in the hosting provider's environment-variable settings. Do not copy the backend `.env` into the frontend or commit it. The local `.env` files are gitignored.

### 3. Link Expo and build the mobile app (EAS)
1. In `savvy-final-frontend/`, install or use the EAS CLI and link this app to your Expo account:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init
   ```
   `eas init` writes your Expo project ID into `app.json`; commit that generated ID before building.
2. In Expo's project environment-variable settings, set `EXPO_PUBLIC_API_URL=https://<your-backend-domain>` for both the `preview` and `production` environments. For the current Render deployment, use `https://savvy-u3i0.onrender.com`. This public URL is embedded at build time; never put API keys or database credentials in an `EXPO_PUBLIC_` variable.
3. Build and install an internal Android APK for device testing:
   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```
4. After testing, create the Android Play Store bundle:
   ```bash
   npx eas-cli@latest build --platform android --profile production
   ```
   EAS will manage Android signing credentials. Submit the resulting AAB through Google Play Console. iOS distribution additionally requires an Apple Developer account and App Store Connect setup.

### 4. Production smoke test
Before sharing the production build, verify registration/login, pantry and household data persistence, recipe generation, text and voice conversations, and behavior when AI/Swiggy services are unavailable. Confirm the app points to the production API URL and that sample results are clearly labelled.
