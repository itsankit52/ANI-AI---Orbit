const AppError = require('../utils/AppError');

function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'ROUTE_NOT_FOUND'));
}

function createErrorHandler(config) {
  // eslint-disable-next-line no-unused-vars
  return function errorHandler(err, req, res, next) {
    let statusCode = err.statusCode || 500;
    let code = err.code || 'INTERNAL_ERROR';
    let message = err.message || 'An unexpected error occurred.';
    let details = err.details || null;

    if (err.type === 'entity.too.large') {
      statusCode = 413;
      code = 'PAYLOAD_TOO_LARGE';
      message = 'Request payload exceeds the allowed size limit.';
    } else if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      statusCode = 400;
      code = 'INVALID_JSON';
      message = 'Malformed JSON in request body.';
    } else if (err.message === 'CORS origin not allowed') {
      statusCode = 403;
      code = 'CORS_FORBIDDEN';
    }

    if (statusCode >= 500 && config.nodeEnv === 'production' && !err.isOperational) {
      message = 'Internal server error.';
      details = null;
    }

    if (res.headersSent) {
      return res.end();
    }

    const payload = {
      success: false,
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
    };

    return res.status(statusCode).json(payload);
  };
}

module.exports = {
  notFoundHandler,
  createErrorHandler,
};
