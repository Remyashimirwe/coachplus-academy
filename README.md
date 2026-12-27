# CoachPlus Academy 
 
CoachPlus Academy is a full-stack education platform built with Next.js, Prisma, and PostgreSQL. It helps schools and coaching organizations manage student requests, teacher applications, attendance, notifications, and admin workflows from a single system. 

## Overview  
 
The platform supports:      
    
- Public landing pages for prospective students and teachers
- Student enrollment and coaching requests  
- Teacher application and approval flow    
- Secure admin dashboard for managing users and requests    
- Attendance tracking for students and teachers  
- Notifications and invite emails   
- Program, subject, and topic management   
- Role-based access for admin, teacher, and student users     
  
## Tech Stack  

- Next.js 16
- React 19
- TypeScript 
- Tailwind CSS
- Prisma ORM
- PostgreSQL
- Resend for email delivery
- Cloudinary for media upload management
- PostgreSQL driver with Prisma adapter

## Project Structure
 
```bash 
.
├── app/                     # App routes, pages, and UI
│   ├── admin/              # Admin dashboard pages and components
│   ├── api/                # Server-side API routes
│   ├── student/            # Student portal pages
│   ├── teacher/            # Teacher portal pages
│   ├── login/              # Authentication pages
│   ├── setup-password/     # Invite password setup flows
│   └── ...
├── prisma/
│   └── schema.prisma        # Database schemas
├── public/                  # Static assets and branding files
├── app/lib/                 # Shared logic and service helpers
├── seed.ts                  # Seed script for admin setup
├── package.json             # Scripts and dependencies
├── next.config.ts
├── middleware.ts
├── tsconfig.json
├── README.md
└── ...
```

## Prerequisites

Before running the project locally, make sure you have:

- Node.js 20+
- npm or pnpm
- PostgreSQL database
- Access to a mail provider if you want invite emails to send through Resend

## Environment Variables

Copy the sample file and adjust the values for your environment:

```bash
cp .env.example .env.local
```

The sample file includes:

```env
DATABASE_URL="postgresql://user:password@localhost:5432/coachplus_academy"
SESSION_SECRET="replace-with-a-long-random-secret"
APP_URL="http://localhost:3000"
ADMIN_EMAIL="admin@coachplusacademy.com"
ADMIN_PASSWORD="admin123"
EMAIL_FROM="CoachPlus Academy <admin@coachplusacademy.com>"
RESEND_API_KEY="your_resend_api_key"

CLOUDINARY_CLOUD_NAME="your_cloud_name"
CLOUDINARY_API_KEY="your_api_key"
CLOUDINARY_API_SECRET="your_api_secret"

# PawaPay wallet integration (server-side only)
PAWAPAY_API_TOKEN="your_pawapay_api_token"
PAWAPAY_BASE_URL="https://api.sandbox.pawapay.io"
PAWAPAY_COUNTRY="RWA"
PAWAPAY_CURRENCY="RWF"
DEVELOPER_COMMISSION_PERCENT="0.5"
PAWAPAY_PROCESSING_FEE_PERCENT="0"

# Optional social sign-in (Google + Apple OAuth)
GOOGLE_CLIENT_ID="your_google_client_id"
GOOGLE_CLIENT_SECRET="your_google_client_secret"
APPLE_CLIENT_ID="your_apple_service_id"
APPLE_TEAM_ID="your_apple_team_id"
APPLE_KEY_ID="your_apple_key_id"
APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
```

Notes:

- `DATABASE_URL` is required for Prisma and the app database connection.
- `RESEND_API_KEY` is optional for local development; if absent, the app logs the invite URL instead of sending email.
- Set `JWT_SECRET` or `SESSION_SECRET` to a secure random value in production. `JWT_SECRET` takes precedence when both are set.
- Push notifications require Firebase service-account JSON in `FIREBASE_SERVICE_ACCOUNT_KEY_ANDROID` and `FIREBASE_SERVICE_ACCOUNT_KEY_IOS`. Android and iOS currently use different Firebase projects, so provide a service account from each matching project. A single `FIREBASE_SERVICE_ACCOUNT_KEY` is supported only when both platforms share one Firebase project. Keep these values in the hosting provider's secret environment settings; never commit service-account keys.
- The admin Search Console dashboard uses the Google Search Console API from the server. Create a dedicated Google Cloud service account, enable the Search Console API, and add that service account email as a user with read access to the verified `sc-domain:coachplus.academy` property. In Railway, set `GOOGLE_SEARCH_CONSOLE_CLIENT_EMAIL` to the service account email, `GOOGLE_SEARCH_CONSOLE_PRIVATE_KEY` to its PEM private key (keep the `\\n` line breaks if storing it as one line), and optionally `GOOGLE_SEARCH_CONSOLE_PROPERTY` to the exact verified property name. Never reuse the Firebase service account key or expose these values as `NEXT_PUBLIC_*` variables. The dashboard reads Search Analytics using Google's read-only scope; report data is cached in memory for five minutes.
- PostHog captures public-site page views using `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` and `NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com`. The admin dashboard uses project `778127` and the US API host. To show PostHog reports inside Admin Settings, create a separate personal API key with only the `query:read` scope and add it to Railway as `POSTHOG_PERSONAL_API_KEY`; also configure `POSTHOG_PROJECT_ID=778127` and `POSTHOG_API_HOST=https://us.posthog.com`. Keep personal keys out of source control and `NEXT_PUBLIC_*` variables. Tracking is limited to page views on public routes; admin, teacher, student, and authentication routes are excluded.
- Wallet payments use PawaPay Merchant API v2. Configure `PAWAPAY_API_TOKEN` on the server only, choose `PAWAPAY_BASE_URL` as `https://api.sandbox.pawapay.io` for sandbox or `https://api.pawapay.io` for production, and set `PAWAPAY_COUNTRY` / `PAWAPAY_CURRENCY` to a country and currency enabled for your PawaPay account. Provider choices are loaded from PawaPay active configuration. Never use a `NEXT_PUBLIC_*` variable for the PawaPay token. Set `DEVELOPER_COMMISSION_PERCENT` to the server-side developer commission rate (`0.5` in the sample); admins cannot change it. For admin platform deposits, set `PAWAPAY_PROCESSING_FEE_PERCENT` to the estimated collection rate agreed with PawaPay; the sample `0` disables that deduction. New deposits charge the amount entered, deduct the configured developer commission and estimated PawaPay fee, then credit the platform only after PawaPay confirms completion. The dashboard uses this confirmed internal balance rather than PawaPay's wallet-balance endpoint. One configured PawaPay rate applies to every enabled deposit provider, so use it only if it matches your account pricing. PawaPay's actual fee may differ and is still applied by PawaPay. In-flight deposits created under the earlier gross-up behavior retain their original amount when retried. Withdrawal approval is manual by default, and payment initiation remains processing until a PawaPay status check reports its final outcome.
- Configure PawaPay callback URLs in its dashboard as `https://<public-host>/api/webhooks/pawapay/deposits`, `/payouts`, `/refunds`, and `/checkouts`. Callback bodies are not trusted for financial updates: deposit and payout callbacks are confirmed with PawaPay's status API before matching wallet transactions are reconciled idempotently. Refund and checkout callbacks are verified but are not stored or posted to the CoachPlus ledger because those transaction flows are not implemented.
- Social sign-in (Google and Apple) uses server-side OAuth with the authorization code flow. The Flutter app calls `/api/auth/oauth/start`, opens the provider page in the system browser, and polls `/api/auth/oauth/poll`; the website buttons hit `/api/auth/oauth/google` and `/api/auth/oauth/apple` directly. Register these redirect URIs with each provider (replace the host with your `APP_URL` in production):
  - Google: `http://localhost:3000/api/auth/oauth/google/callback` (production: `https://<your-domain>/api/auth/oauth/google/callback`)
  - Apple: `https://<your-domain>/api/auth/oauth/apple/callback` (Apple requires an HTTPS return URL)

  Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from Google Cloud Console, and `APPLE_CLIENT_ID` (Service ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` (the `.p8` contents; `\n` escapes are supported). Keep all secrets server-side and never expose them through `NEXT_PUBLIC_*`. If a provider is not configured, the start endpoints return `503` with a clear message and the email flow keeps working. New OAuth accounts are created with `onboardingComplete=false` and are sent to `/onboarding` (web) or the Flutter onboarding chooser on first login; existing accounts with the same verified email are linked and keep their onboarding state. Teacher applications created through onboarding still go through admin review. Apply the `20261220000000_add_onboarding_and_oauth` migration before deploying.
- The admin and teacher wallets are protected by a 6-digit passcode in addition to the account password. A passcode is created from `/<role>/wallet/security`, stored as a peppered bcrypt hash, and requires the account password (and the current passcode when changing it) so a forgotten passcode can always be reset with the password. Unlocking issues a signed, httpOnly `wallet_unlock` cookie that expires after 10 minutes; every unlock, failed attempt, lock, and credential change is written to `WalletSecurityEvent` with hashed IPs. Eight wrong passcodes lock the wallet for 15 minutes, and the unlock/passcode/password routes are also rate limited by `ApiRateLimit`. Locking the wallet, changing the passcode, or changing the password bumps a server-side session version, so previously issued unlock cookies stop working immediately. Wallet APIs return `403 WALLET_SETUP_REQUIRED` before a passcode exists and `423 WALLET_LOCKED` while locked; the wallet pages redirect to `/<role>/wallet/security` or `/<role>/wallet/unlock` accordingly. Deposits and earnings credits use dedicated pages (`/admin/wallet/deposit`, `/admin/wallet/earnings`) instead of modals. The additive wallet security migrations must be applied before deploying.

## Installation

```bash
npm install
```

## Database Setup

Generate Prisma client and apply the schema:

```bash
npx prisma generate
npx prisma db push
```

If you want the default admin account seeded:

```bash
node seed.ts
```

This creates an admin user using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from your environment.

## Run the App

Start the development server:

```bash
npm run dev
```

Then open:

```text
http://localhost:3000
```

## Useful Scripts

```bash
npm run dev      # run local development server
npm run build    # generate Prisma client and build production app
npm run start    # run production build
npm run lint     # run ESLint checks
```

## Admin Access

After seeding, sign in using the admin credentials created by `seed.ts` or the values from your `.env.local` file.

## Features in More Detail

### Student Experience

Students can request coaching, specify preferred programs, learning styles, and scheduling windows, and then track status through the academy workflow.

### Teacher Experience

Teachers can apply, upload profile information, and receive approvals through a structured application and invite flow.

### Admin Experience

Admins manage:

- teacher applications
- student requests
- invited accounts
- attendance logs
- program catalog
- notifications and communication

### Attendance and Reporting

The system tracks both student and teacher attendance, stores remarks and time usage, and supports structured reporting for follow-up and review.

## Deployment

This project is designed for deployment on modern hosting platforms like Vercel or any Node.js environment with PostgreSQL support.

### Confirmed hosting (Railway)

`railway.toml` in this repository configures Railway as the deployment target:

- `preDeployCommand = ["npm run db:migrate:deploy"]` runs `scripts/migrate-deploy-with-retry.mjs`, which uses `DIRECT_URL` (or `DATABASE_URL` on Railway) to apply committed Prisma migrations. **Every Railway deploy therefore runs pending migrations before the new version starts** — do not deploy while a migration is unapproved.
- `startCommand = "npm start -- --hostname 0.0.0.0 --port $PORT"` starts the Next.js server.
- `scripts/build.mjs` also applies migrations, but only when `VERCEL=1` and `VERCEL_ENV=production`; on Railway it just generates Prisma and builds.
- There is no `vercel.json`, Dockerfile, or deployment GitHub workflow in this repository (the only workflows build iOS).

### Cron jobs

There is no scheduler configuration in the repository. These routes must be scheduled by the host (for example, Railway cron services or an external scheduler calling with `Authorization: Bearer $CRON_SECRET`):

- `POST /api/admin/cron/payment-reconciliation` — re-checks stale PawaPay deposits/withdrawals.
- `POST /api/admin/cron/subscription-renewals` — initiates PawaPay renewal deposits for due subscriptions.
- `POST /api/admin/cron/process-emails` — sends scheduled teacher-application emails.

All cron routes require `CRON_SECRET` (recommended: 32+ random characters) or an admin session. The `x-vercel-cron` header is only trusted when `VERCEL=1`; on Railway it authorises nothing.

### Classroom, refunds and credits configuration

- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — LiveKit Cloud project (or a self-hosted LiveKit server URL and keys). Used by `POST /api/bookings/:id/room-token` and verified by `POST /api/webhooks/livekit`. Point the LiveKit webhook URL at `https://<app-host>/api/webhooks/livekit`.
- `PAWAPAY_REFUNDS_ENABLED=true` — allows admin-approved refunds to be sent to PawaPay. Leave unset/false until the refund flow is verified in PawaPay's sandbox; approvals still record the decision but do not move money.

### Recommended production setup

- PostgreSQL database hosted securely
- Environment variables configured in production
- Strong `JWT_SECRET` or `SESSION_SECRET`
- `APP_URL` set to `https://coachplusacademy.com` in production
- `DIRECT_URL` set to the unpooled PostgreSQL URL for production migrations (or use a direct `DATABASE_URL`)
- `RESEND_API_KEY` configured for outbound email deliveries

## Notes

- The app uses Prisma with PostgreSQL and is optimized for a hosted database such as Neon, Supabase, or a managed Postgres service.
- Vercel production builds apply committed Prisma migrations before building; Preview builds do not touch the production database.
- The default app name in package metadata is `wecouch`, but the product branding is CoachPlus Academy.

## License

This project does not currently include a license file. If you are using this repository internally, confirm your licensing and usage terms with your organization before publishing or distributing it.
