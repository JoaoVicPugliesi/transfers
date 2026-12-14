# Alencar Motors Transfers

## Delivery and audit

The destination originally contained two empty directories. The source was the adjacent transfers_i/client and transfers_i/service. Those repositories were left intact. The original JavaScript client assembled login, profile, registration, search, transfer panels, participants, notifications, confirmations and observation forms directly in the DOM. The Fastify TypeScript service used custom GET/POST/UPDATE/DELETE endpoints, Redis, Argon2id, Zod and Supabase. Several decisions relied on a submitted username. Transfer dates and delayed updates came from the client. The database linked creators by username, participants and deliveries by composite keys and observations by transfer only. It had no sender for observations. Roles are admin and user. Status values are pending, delayed and concluded.

The replacement keeps Fastify, TypeScript, Zod, Argon2id and the existing PostgreSQL database. The React client uses Portuguese labels, the original hosted logo and the supplied palette. Reference screenshots were unavailable. Fastify calls Supabase REST RPC directly with a server-only secret. PostgreSQL sessions replace the need for Redis. Use the new client and service together. Old endpoints are not compatible.

## Run and deploy

Node 26 and npm were used for verification. From the workspace run these commands in PowerShell.

    Set-Location client
    npm.cmd ci
    npm.cmd run build
    Set-Location ../server
    npm.cmd ci
    npm.cmd test
    npm.cmd start

Fastify serves client/dist and /api together at http://127.0.0.1:3000 by default. For development, client npm run dev proxies /api to port 3000. On this machine the service can read the sibling transfers_i/service/.env. For standalone deployment set SUPABASE_URL and SUPABASE_SECRET_KEY in the server environment or server/.env. Never ship this file to the browser. Set HOST and PORT as appropriate, NODE_ENV=production, terminate HTTPS in front of the service and supervise the Node process. The service rate limits by source IP. Check shared proxy behavior before rollout. The UI uses hash navigation. Keep client/dist adjacent to server.

The local preview at http://127.0.0.1:3218 uses the live database and SWEEP=off. Writes from the UI are real. A normal start runs the overdue job immediately and every minute. Three pending rows were beyond their deadlines during audit. Starting the job will create in-app notifications for eligible participants. Retrieval calculates status independently of the job. No external hosting, DNS change, old host shutdown or employee credential sign-in was performed. The legacy public key can no longer use the database. Remove the old hosting deployment through its provider when available.

## Database changes already applied to Supabase transfers

Do not replay on the live database. The existing six tables and data were retained. Counts before and after the additive migration were 29 transfers, 58 assignments, 33 observations, 187 notifications and 168 deliveries. Four existing admin accounts had Argon2id hashes. All initial deadlines were 20 days. No password conversion or historical sender inference was needed.

1. server/supabase/migrations/20261214183945_transfer_workspace.sql adds transfer_messages, transfer_activity, message_receipts, app_sessions, active and archive flags, previous_id, indexes and transactional functions am_api and am_event. The service role alone can call these through the Data API. New tables deliberately have RLS and no public policies. Message receipts reuse notification read state.
2. server/cutover.sql corresponds to the hosted retire_public_transfer_access migration. It revokes public, anon and authenticated access to legacy tables. Verified zero accessible tables and no RPC access for both API roles. The server role retained ten tables and RPC access. A live HTTP check returned 401 for the old public key and 200 for the private key. Earlier permissive policies remain dormant. Do not grant these tables back to public roles. Review historical access logs and consider credential rotation because of the earlier exposure. No breach was established.

## API under /api

Send JSON, the HTTP-only session cookie and X-Transfers set to 1 for mutations. Sessions use random tokens, SHA-256 digests in storage, a 12-hour lifetime, Strict SameSite and Secure in production. Login and password confirmations are rate limited. The server verifies Argon2id and never returns hashes to the browser. Account changes invalidate other sessions. All account, assignment and notification access checks run server-side.

- POST /login, /logout and GET or PUT /me
- GET or POST /users and PUT /users/:userId
- GET /dashboard and GET /transfers accept from and to creation dates. Both return scoped rows and aggregates.
- POST /transfers, GET or PUT or DELETE /transfers/:id. PUT includes the complete participants array. GET includes participants, conversation, legacy observations and activity.
- POST /transfers/:id/complete, /transfers/:id/messages and /transfers/:id/seen
- POST /transfers/:id/observations, PUT or DELETE /transfers/:id/observations/:observation, POST with /resolve or /reopen appended
- GET /notifications, POST /notifications/read or /notifications/:note/read and DELETE /notifications/:note

## Behavior and limits

- The original client used Sao Paulo local timestamps. The database adds 20 calendar days and the server interprets current local timestamps as UTC−03. The upcoming window is three days. Monthly bars show creations and completions for the selected creation cohort over six months ending at the selected end date or today.
- Admins create transfers and manage assignments. Assigned employees can chat and complete with password confirmation after resolving observations. Historical observations retain dates and descriptions separately. The activity log starts at migration with creation and completion reconstructed from real dates where available. Chat is append-only.
- Active code duplicates are rejected case-insensitively under a transaction lock. Completed codes and plates can be reused. Transfer reactivation starts a linked process with its own deadline. Transfer and observation removal archives records. Removed participants receive notice but lose detail access.
- Polling refreshes open conversations every four seconds, notifications every eight and lists every fifteen. Lists paginate and filter in React. The API fetches full authorized datasets and complete conversations. Consider server pagination and incremental chat retrieval if volume grows. The last 2,000 incoming messages are acknowledged per open conversation. No external push messages are sent.

## Files and verification

- Root .gitignore and README.md. Both projects include package.json, package-lock.json and tsconfig.json.
- client/index.html, vite.config.js, main.tsx and style.css contain the responsive UI, forms, dashboard charts, tables, profile, users, timeline, chat and notifications.
- server/main.ts handles startup, static delivery, RPC and the scheduler. api.ts handles REST, authentication and validation. domain.ts handles analytics and time calculations. Database files are listed above.
- server/test.ts, fixture.sql and browser.mjs are isolated tests. Never apply fixture.sql to Supabase. npm test compiles TypeScript and passed all three tests covering deadline boundaries, PostgreSQL lifecycle and login throttling. The lifecycle covers roles, multiple participants, duplicate codes, message senders and timestamps, unread tracking, observation completion guards, repeated sweeps, late completion, dashboard totals, removal, profile edits, deactivation and logout.
- npm run browser in server after both builds uses installed Edge and an in-memory PGlite database. Passed at 1440 and 390 pixels with two independent sessions, login, creation, assignment and bidirectional automatic chat delivery. Both production builds passed. Vite reported nonblocking lucide-react use-client directive warnings.
- Live checks used aggregate queries, a rolled-back service-role session for list, detail and notification reads, HTTP access checks and invalid login rejection. No employee passwords, test transfers or test messages were used in production.
