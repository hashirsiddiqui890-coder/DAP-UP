import { startServer } from './server';

startServer().catch((error: unknown) => {
  console.error('Failed to start DAB UP server:', error);
  process.exit(1);
});
