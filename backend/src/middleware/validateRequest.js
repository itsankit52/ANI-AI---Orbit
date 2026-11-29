const AppError = require('../utils/AppError');

const CONVERSATION_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

function validateConversationId(id) {
  if (id === undefined || id === null || id === '') {
    return true;
  }
  return typeof id === 'string' && CONVERSATION_ID_PATTERN.test(id);
}

function createChatValidator(config) {
  return function validateChatRequest(req, res, next) {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return next(new AppError('Request body must be a JSON object.', 400, 'INVALID_BODY'));
    }

    const { message, conversationId } = body;

    if (typeof message !== 'string' || message.trim().length === 0) {
      return next(new AppError('Message cannot be empty.', 400, 'EMPTY_MESSAGE'));
    }

    if (message.length > config.maxMessageLength) {
      return next(
        new AppError(
          `Message exceeds maximum allowed length of ${config.maxMessageLength} characters.`,
          400,
          'MESSAGE_TOO_LONG'
        )
      );
    }

    if (conversationId !== undefined && !validateConversationId(conversationId)) {
      return next(new AppError('Invalid conversationId format.', 400, 'INVALID_CONVERSATION_ID'));
    }

    req.validatedChat = {
      message: message.trim(),
      conversationId: conversationId ? conversationId.trim() : undefined,
    };

    return next();
  };
}

function validateConversationParam(req, res, next) {
  const { id } = req.params;
  if (!id || !CONVERSATION_ID_PATTERN.test(id)) {
    return next(new AppError('Invalid conversation ID.', 400, 'INVALID_CONVERSATION_ID'));
  }
  return next();
}

module.exports = {
  createChatValidator,
  validateConversationParam,
};
