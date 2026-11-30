// env is imported first so the process exits immediately on bad config,
// before the HTTP server binds to its port.
import { env } from './config/env.js';
import app from './app.js';
import logger from './common/logger.js';
import { initDummyHash } from './common/password.js';

const PORT = env.PORT;

// Warm up the argon2 dummy hash so the first failed login has the same
// timing as subsequent ones (prevents user enumeration via response time).
initDummyHash()
  .then(() => {
    app.listen(PORT, () => {
      logger.info({ port: PORT, nodeEnv: env.NODE_ENV }, 'API server listening');
    });
  })
  .catch((err) => {
    logger.error({ err }, 'Failed to initialise server');
    process.exit(1);
  });
