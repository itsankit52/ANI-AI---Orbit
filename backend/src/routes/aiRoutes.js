const express = require('express');

function createAiRoutes({ aiController }) {
  const router = express.Router();
  router.get('/status', aiController.getAiStatus);
  router.get('/models', aiController.getModels);
  return router;
}

module.exports = {
  createAiRoutes,
};
