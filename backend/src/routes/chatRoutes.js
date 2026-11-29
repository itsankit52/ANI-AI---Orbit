const express = require('express');

function createChatRoutes({ chatController, validateChatRequest }) {
  const router = express.Router();

  router.post('/', validateChatRequest, chatController.chat);
  router.post('/stream', validateChatRequest, chatController.streamChat);

  return router;
}

module.exports = {
  createChatRoutes,
};
