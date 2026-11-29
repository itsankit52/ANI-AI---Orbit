const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { config: defaultConfig } = require('./config/env');
const { createOllamaService } = require('./services/ollamaService');
const { createConversationService } = require('./services/conversationService');
const { createAiController } = require('./controllers/aiController');
const { createChatController } = require('./controllers/chatController');
const { createConversationController } = require('./controllers/conversationController');
const { createHealthRoutes } = require('./routes/healthRoutes');
const { createAiRoutes } = require('./routes/aiRoutes');
const { createChatRoutes } = require('./routes/chatRoutes');
const { createConversationRoutes } = require('./routes/conversationRoutes');
const { createChatValidator } = require('./middleware/validateRequest');
const { createApiRateLimiter } = require('./middleware/rateLimiter');
const { notFoundHandler, createErrorHandler } = require('./middleware/errorHandler');

function createApp(dependencies = {}) {
  const config = dependencies.config || defaultConfig;
  const ollamaService =
    dependencies.ollamaService ||
    createOllamaService({
      config,
      fetchImpl: dependencies.fetchImpl || global.fetch,
    });
  const conversationService =
    dependencies.conversationService || createConversationService({ config });

  const aiController = createAiController({ ollamaService });
  const chatController = createChatController({ ollamaService, conversationService });
  const conversationController = createConversationController({ conversationService });
  const validateChatRequest = createChatValidator(config);

  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow requests with no Origin header (e.g. curl, server-to-server, tests)
        if (!origin) {
          return callback(null, true);
        }
        const normalized = origin.replace(/\/+$/, '');
        if (config.clientOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(new Error('CORS origin not allowed'));
      },
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    })
  );

  app.use(express.json({ limit: '64kb' }));

  if (!dependencies.disableRateLimit) {
    app.use('/api', createApiRateLimiter());
  }

  app.use('/api/health', createHealthRoutes());
  app.use('/api/ai', createAiRoutes({ aiController }));
  app.use('/api/chat', createChatRoutes({ chatController, validateChatRequest }));
  app.use('/api/conversations', createConversationRoutes({ conversationController }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(config));

  return { app, config, ollamaService, conversationService };
}

module.exports = {
  createApp,
};
