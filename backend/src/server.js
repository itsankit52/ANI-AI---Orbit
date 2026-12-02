
const { createApp } = require('./app');

function startServer() {
  const { app, config } = createApp();

  const port = process.env.PORT || config.port;

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`[Orbit AI Backend] Server running on port ${port}`);
    console.log(`[Orbit AI Backend] AI provider: GroqCloud (model: ${config.groqModel})`);
    console.log(`[Orbit AI Backend] Allowed CORS origins: ${config.clientOrigins.join(', ')}`);
    if (!config.hasGroqApiKey) {
      console.warn('[Orbit AI Backend] GROQ_API_KEY is not set. AI chat is disabled until it is configured.');
    }
  });

  server.requestTimeout = config.requestTimeoutMs + 5000;

  const shutdown = (signal) => {
    console.log(`[Orbit AI Backend] Received ${signal}. Shutting down gracefully...`);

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
