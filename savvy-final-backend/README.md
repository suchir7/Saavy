# Savvy Backend (Supabase PostgreSQL + Multi-Model AI)

## One-time setup

### 1. Supabase Database
1. Create a free project at https://supabase.com
2. Go to **Project Settings → Database → Connection string → URI**
3. Select **Session Pooler** (IPv4-compatible for Render / Railway / local dev)
4. Paste it into `.env` as `DATABASE_URL=...` and keep `DB_SSL=true`

The app will **automatically create all 15 tables and indexes** on first start.

### 2. Free Multi-Model AI (Groq + Google Gemini)
- `GROQ_API_KEY` — powers fast intent detection (`llama-3.3-70b-versatile`) and voice transcription (`whisper-large-v3-turbo`)
- `GOOGLE_API_KEY` — powers recipe ingredient parsing (`gemini-2.5-flash`) and cross-provider failover

---

## Commands

### Install dependencies
```bash
npm install
```

### Start (development — auto-restarts on file change)
```bash
npm run dev
```

### Start (production)
```bash
npm start
```

### Run migrations manually (usually not needed — runs on start)
```bash
npm run migrate
```

---

## Verify it's working
Open in browser: http://localhost:3000/health
You should see: `{"status":"ok","service":"savvy-backend",...}`
