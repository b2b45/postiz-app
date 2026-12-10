import { createApp } from './app.ts';
import { createHttpServer } from './server.ts';

const app = await createApp();
const server = createHttpServer(app);
server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${app.config.port} is already in use. Set another PORT in .env.`);
  } else {
    console.error(error.message);
  }
  process.exit(1);
});
server.listen(app.config.port, app.config.host, () => {
  const shown = app.config.host === '0.0.0.0' ? '127.0.0.1' : app.config.host;
  const root = app.config.basePath || '/';
  console.log(`PostiZar Pro is ready at http://${shown}:${app.config.port}${root}`);
  console.log(
    `Postiz mode: ${app.config.postizMode}. Zernio bridge: ${app.config.zernio.enabled ? 'on' : 'off'}.`
  );
  console.log('Nothing posts until you approve it.');
});
