function createAiController({ ollamaService }) {
  async function getAiStatus(req, res, next) {
    try {
      const status = await ollamaService.getStatus();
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
      const data = await ollamaService.listModels();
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
