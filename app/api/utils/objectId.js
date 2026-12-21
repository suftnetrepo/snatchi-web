import mongoose from 'mongoose';

export const isValidObjectId = (id) =>
  id instanceof mongoose.Types.ObjectId || (typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id));
