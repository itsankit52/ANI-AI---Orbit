const AppError = require('../utils/AppError');

function createConversationController({ conversationService }) {
  function listConversations(req, res) {
    const items = conversationService.listConversations();
    res.status(200).json({
      success: true,
      data: items,
    });
  }

  function createConversation(req, res) {
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : 'New Conversation';
    const conversation = conversationService.createConversation(title);
    res.status(201).json({
      success: true,
      data: conversation,
    });
  }

  function getConversation(req, res, next) {
    const conversation = conversationService.getConversation(req.params.id);
    if (!conversation) {
      return next(new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND'));
    }
    return res.status(200).json({
      success: true,
      data: conversation,
    });
  }

  function deleteConversation(req, res, next) {
    const deleted = conversationService.deleteConversation(req.params.id);
    if (!deleted) {
      return next(new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND'));
    }
    return res.status(200).json({
      success: true,
      data: { deleted: true, id: req.params.id },
    });
  }

  function clearConversation(req, res, next) {
    const cleared = conversationService.clearConversation(req.params.id);
    if (!cleared) {
      return next(new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND'));
    }
    return res.status(200).json({
      success: true,
      data: cleared,
    });
  }

  return {
    listConversations,
    createConversation,
    getConversation,
    deleteConversation,
    clearConversation,
  };
}

module.exports = {
  createConversationController,
};
