import { AppModule } from './app.module.js';
import { log } from './common/logger.js';
import { loadConfig } from './config/env.js';
import { createApp } from './create-app.js';

const config = loadConfig(process.env);
const app = await createApp(AppModule.register(config));
app.enableShutdownHooks();
await app.listen(config.env.PORT);
log.info('listening', { port: config.env.PORT });
