
const { createApp } = require('./app');

function startServer() {
  const { app, config } = createApp();

  const port = process.env.PORT || config.port;

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`[ANI Backend] Server running on port ${port}`);
    console.log(`[ANI Backend] Configured AI model: ${config.ollamaModel}`);
  });

  server.requestTimeout = config.requestTimeoutMs + 5000;

  const shutdown = (signal) => {
    console.log(`[ANI Backend] Received ${signal}. Shutting down gracefully...`);

    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = {
  startServer,
};
