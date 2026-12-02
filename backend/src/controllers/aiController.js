function createAiController({ aiService }) {
  async function getAiStatus(req, res, next) {
    try {
      const status = await aiService.getStatus();
      res.status(200).json({
        success: true,
        data: status,
      });
    } catch (error) {
      next(error);
    }
  }

  async function getModels(req, res, next) {
    try {
      const data = await aiService.listModels();
      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  return {
    getAiStatus,
    getModels,
  };
}

module.exports = {
  createAiController,
};
