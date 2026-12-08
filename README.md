# BFHL Team Lead Field Input Portal

Independent highway maintenance Field Input Portal for **BFHL – Baharampore–Farakka Section (NH-12, West Bengal, KM 191.700 to KM 292.300)**.

## Architecture
- `backend/` — Independent Node.js + Express + TypeScript + Mongoose REST API.
- `frontend/` — Independent React 19 + Vite + Tailwind CSS v4 mobile-first Team Lead web app.
- `Data/BFHL_BOQ01.xlsx` — Authoritative BOQ source workbook (`UpdatedBOQ`, `RHS final`, `LHS final`).

## Local Setup

### 1. Configure Environment Variables
Copy `backend/.env.example` to `backend/.env` and set your independent BFHL MongoDB URI and JWT secret:
```env
PORT=5050
NODE_ENV=development
MONGODB_URI=mongodb://localhost:27017/bfhl_field_portal
CORS_ORIGIN=http://localhost:5174
JWT_SECRET=replace_with_a_strong_32_plus_char_secret
```
(Optionally copy `frontend/.env.example` to `frontend/.env` if hosting on separate origins.)

### 2. Install Dependencies
```bash
npm --prefix backend install
npm --prefix frontend install
```

### 3. Seed BFHL Project & BOQ Master Data
```bash
npm --prefix backend run seed:master
```
*(Seeds only the BFHL NH-12 Project config, 24 BOQ Activities from `BFHL_BOQ01.xlsx`, and provisional BC/DBM checklist templates. No fake users or submissions are created.)*

### 4. Provision a Team Lead Account
Public self-registration is disabled. Create authorized Team Lead accounts via CLI:
```bash
npm --prefix backend run provision:user -- --fullName="Team Lead Name" --username="tl.username" --email="tl@example.com" --password="YourStrongPassword" --role="team_lead"
```

### 5. Run Locally
```bash
# Terminal 1 (Backend API on port 5050)
npm --prefix backend run dev

# Terminal 2 (Frontend Vite app on port 5174)
npm --prefix frontend run dev
```

### 6. Run Automated Tests
```bash
npm --prefix backend test
```
