const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { config: defaultConfig } = require('./config/env');
const { createGroqService } = require('./services/groqService');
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
  const aiService =
    dependencies.aiService ||
    createGroqService({
      config,
      fetchImpl: dependencies.fetchImpl || global.fetch,
    });
  const conversationService =
    dependencies.conversationService || createConversationService({ config });

  const aiController = createAiController({ aiService });
  const chatController = createChatController({ aiService, conversationService });
  const conversationController = createConversationController({ conversationService });
  const validateChatRequest = createChatValidator(config);

  const app = express();

  const allowedOrigins = new Set(config.clientOrigins);
  const corsOptions = {
    origin(origin, callback) {
      // Allow requests with no Origin header (e.g. curl, server-to-server, tests)
      if (!origin) {
        return callback(null, true);
      }
      let normalized;
      try {
        normalized = new URL(origin).origin;
      } catch {
        normalized = null;
      }
      if (normalized && allowedOrigins.has(normalized)) {
        // Reflects the exact requesting origin; never "*".
        return callback(null, true);
      }
      return callback(new Error('CORS origin not allowed'));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    // The frontend uses no cookies or credentialed fetches, so credentials stay disabled.
    credentials: false,
    optionsSuccessStatus: 204,
    maxAge: 600,
  };

  // CORS runs before body parsing, rate limiting, routes and error handlers, so
  // preflights are answered first and every response (including errors) carries CORS headers.
  app.use(cors(corsOptions));
  app.use(helmet());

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

  return { app, config, aiService, conversationService };
}

module.exports = {
  createApp,
};
