# Backend Local Development

The frontend and backend remain separate applications in one repository. Install and run each from its own directory; the root frontend package manager and lockfile are not used to install backend dependencies.

## Requirements

- Node.js 24 LTS and npm. `/backend/package.json` and the root frontend package both exclude Node 26.
- Install dependencies from `/backend` with `npm ci` using the checked-in `backend/package-lock.json`.
- No Azure account or `.env` file is needed for health routes, unit tests or the isolated PGlite migration/RLS test. Authenticated business API calls require a matching Supabase project URL and anon key; production refuses to start without them.

## Start the API

From the repository root:

```powershell
cd backend
npm ci
npm run dev
```

The development server watches `backend/src` and listens on `0.0.0.0:3000` by default. Check `http://localhost:3000/health/live`, `http://localhost:3000/health/ready`, `http://localhost:3000/api/v1/health`, or `http://localhost:3000/api/v1/openapi.json`. Set `PORT` if the default is occupied. Workspace routes return a safe 503 until `SUPABASE_URL` and `SUPABASE_ANON_KEY` are configured for a non-production project.

To run a production-style local build:

```powershell
npm run build
npm start
```

`npm start` serves the compiled files in `backend/dist`; it does not run a build or migrations automatically. Set environment values in the shell before starting the process. `.env.example` documents keys but is not automatically loaded and must not be populated with real secrets or committed local credentials.

## Checks

Run the backend checks from `/backend`:

```powershell
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
```

`npm test` uses the in-process Hono request API with stubbed Supabase Auth/PostgREST responses. `npm run test:integration` uses a real Node HTTP listener on an ephemeral loopback port and PGlite to execute the actual checked-in migration and RLS policies. No test makes a production network call. Root frontend checks remain separate and should be run from the repository root, for example `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.

The application handles SIGINT and SIGTERM for orderly shutdown, with a bounded forced-close timeout. It does not start background tasks. Do not introduce CPU-heavy request work or detached/unbounded promises into the API process.
