const express = require('express');
const { validateConversationParam } = require('../middleware/validateRequest');

function createConversationRoutes({ conversationController }) {
  const router = express.Router();

  router.get('/', conversationController.listConversations);
  router.post('/', conversationController.createConversation);
  router.get('/:id', validateConversationParam, conversationController.getConversation);
  router.delete('/:id', validateConversationParam, conversationController.deleteConversation);
  router.post('/:id/clear', validateConversationParam, conversationController.clearConversation);

  return router;
}

module.exports = {
  createConversationRoutes,
};
