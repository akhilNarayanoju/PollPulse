# PollPulse

Live polls with real-time results, chat and Q&A.

- `client/`: Angular
- `server/`: Express, TypeScript and MongoDB

## Run locally

Requires Node.js 24 and MongoDB running on `localhost:27017`.

```
npm run install:all
npm run dev
```

- App: http://localhost:4200
- API health check: http://localhost:3000/health

The server works without any configuration. To change the defaults, copy
`server/.env.example` to `server/.env`.

## Database

The server connects to `mongodb://127.0.0.1:27017/pollpulse` unless `MONGODB_URI` is set in
`server/.env`. MongoDB creates the database on first use, and the server creates the
indexes each time it starts (see `server/src/db.ts`).
