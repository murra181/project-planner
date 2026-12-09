import { buildApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

async function main() {
  const { app } = await buildApp({ startScheduler: true });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port, host });
  console.log(`Workbench server listening on http://${host}:${port}`);
}

main().catch((err) => {
  console.error('Failed to start Workbench server:', err);
  process.exit(1);
});
