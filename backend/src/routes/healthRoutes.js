const express = require('express');
const { getHealth } = require('../controllers/healthController');

function createHealthRoutes() {
  const router = express.Router();
  router.get('/', getHealth);
  return router;
}

module.exports = {
  createHealthRoutes,
};
