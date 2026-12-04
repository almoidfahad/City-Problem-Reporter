/**
 * Operational error with an HTTP status code.
 * Thrown anywhere in the app and converted to the standard JSON response
 * shape (or an error page) by the central errorHandler middleware.
 */
export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly errors?: unknown;
  public readonly isOperational = true;

  constructor(statusCode: number, message: string, errors?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errors = errors;
    Error.captureStackTrace?.(this, ApiError);
  }

  static badRequest(message = 'Bad request', errors?: unknown) {
    return new ApiError(400, message, errors);
  }
  static unauthorized(message = 'Authentication required') {
    return new ApiError(401, message);
  }
  static forbidden(message = 'You do not have permission to perform this action') {
    return new ApiError(403, message);
  }
  static notFound(message = 'Resource not found') {
    return new ApiError(404, message);
  }
  static conflict(message = 'Resource already exists') {
    return new ApiError(409, message);
  }
  static unprocessable(message = 'Validation failed', errors?: unknown) {
    return new ApiError(422, message, errors);
  }
  static tooLarge(message = 'Payload too large') {
    return new ApiError(413, message);
  }
  static unavailable(message = 'Service temporarily unavailable') {
    return new ApiError(503, message);
  }
  static internal(message = 'Something went wrong') {
    return new ApiError(500, message);
  }
}
