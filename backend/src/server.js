const { createApp } = require('./app');

function startServer() {
  const { app, config } = createApp();

  const server = app.listen(config.port, '127.0.0.1', () => {
    console.log(`[ANI Backend] Server listening on http://localhost:${config.port}`);
    console.log(`[ANI Backend] Configured Ollama model: ${config.ollamaModel}`);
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
