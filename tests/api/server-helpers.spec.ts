import { test, expect } from '@playwright/test';
import mongoose from 'mongoose';
import { isValidObjectId } from '../../app/api/utils/objectId';
import { HttpError, invalidObjectIdError, statusFromError } from '../../app/api/utils/httpError';
import { describeStripeError } from '../../app/api/services/stripeConnectService';

test.describe('isValidObjectId', () => {
  test('accepts a 24-character hex string and ObjectId instances', () => {
    expect(isValidObjectId('64b7f1c2e4b0a1b2c3d4e5f6')).toBe(true);
    expect(isValidObjectId(new mongoose.Types.ObjectId())).toBe(true);
  });

  test('rejects malformed identifiers, including 12-character strings', () => {
    expect(isValidObjectId('not-an-id')).toBe(false);
    expect(isValidObjectId('abcdefghijkl')).toBe(false);
    expect(isValidObjectId('64b7f1c2e4b0a1b2c3d4e5fz')).toBe(false);
    expect(isValidObjectId(undefined)).toBe(false);
    expect(isValidObjectId(null)).toBe(false);
  });
});

test.describe('invalid ObjectId errors map to HTTP 400', () => {
  test('invalidObjectIdError keeps the existing JSON message body', () => {
    const error = invalidObjectIdError('project_id');

    expect(error).toBeInstanceOf(HttpError);
    expect(error.statusCode).toBe(400);
    expect(JSON.parse(error.message)).toEqual([{ field: 'project_id', message: 'Invalid MongoDB ObjectId' }]);
  });

  test('statusFromError maps HttpError, Mongoose CastError and unknown errors', () => {
    expect(statusFromError(invalidObjectIdError('id'))).toBe(400);
    expect(statusFromError(new HttpError('nope', 404))).toBe(404);

    const cast = new mongoose.Error.CastError('ObjectId', 'bad', '_id');
    expect(statusFromError(cast)).toBe(400);

    expect(statusFromError(new Error('boom'))).toBe(500);
  });

  test('statusFromError does not pass through foreign statusCode values', () => {
    const stripeLike = Object.assign(new Error('Card declined'), { statusCode: 402, type: 'StripeCardError' });
    expect(statusFromError(stripeLike)).toBe(500);
  });
});

test.describe('describeStripeError', () => {
  const stripeError = (type: string, message: string, code?: string) =>
    Object.assign(new Error(message), { type, code });

  test('returns null for non-Stripe errors so callers keep their own handling', () => {
    expect(describeStripeError(new Error('database down'))).toBeNull();
    expect(describeStripeError(null)).toBeNull();
  });

  test('classifies an authentication failure as a 502 with a stable code', () => {
    const result = describeStripeError(stripeError('StripeAuthenticationError', 'Invalid API Key provided'));
    expect(result).toEqual(expect.objectContaining({ status: 502, code: 'stripe_auth_failed' }));
  });

  test('classifies a key/account mode mismatch', () => {
    const result = describeStripeError(
      stripeError('StripeInvalidRequestError', 'No such account: a test mode key was used with a live account')
    );
    expect(result?.code).toBe('stripe_mode_mismatch');
    expect(result?.status).toBe(502);
  });

  test('classifies a missing resource and falls back to a generic Stripe error', () => {
    expect(
      describeStripeError(stripeError('StripeInvalidRequestError', 'No such account', 'resource_missing'))?.code
    ).toBe('stripe_account_not_found');
    expect(describeStripeError(stripeError('StripeAPIError', 'Something else'))?.code).toBe('stripe_error');
  });
});
