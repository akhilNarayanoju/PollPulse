import { createServer } from 'node:http';
import { createApp } from './app';
import { config } from './config';
import { openDatabase } from './db';
import { createLive } from './live';

async function main() {
  const db = await openDatabase();
  const live = createLive(db);
  const server = createServer(createApp(db, live));
  live.io.attach(server);

  server.listen(config.port, () => {
    console.log(`API running on http://localhost:${config.port}`);
  });
}

main().catch((error) => {
  console.error('Server failed to start:', error);
  process.exit(1);
});
