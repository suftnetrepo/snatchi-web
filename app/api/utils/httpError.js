export class HttpError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

export const invalidObjectIdError = (field) =>
  new HttpError(JSON.stringify([{ field, message: 'Invalid MongoDB ObjectId' }]), 400);

export const statusFromError = (error) => {
  if (error instanceof HttpError) return error.statusCode;
  if (error?.name === 'CastError') return 400;
  return 500;
};
