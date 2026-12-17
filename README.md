# PollPulse

Live polls with real-time results, chat and Q&A.

- `client/`: Angular
- `server/`: Express, TypeScript and SQLite

## Run locally

Requires Node.js 24.

```
npm run install:all
npm run dev
```

- App: http://localhost:4200
- API health check: http://localhost:3000/health

The server works without any configuration. To change the defaults, copy
`server/.env.example` to `server/.env`.

## Database

The SQLite file is created at `server/data/pollpulse.db` on first start. Files in
`server/migrations/` are applied in order each time the server starts. To change the
tables, add a new numbered file such as `002-comments.sql`.
