import { HttpError, invalidObjectIdError } from '../utils/httpError';

import { mongoConnect } from '@/utils/connectDb';
import Project from '../models/project';
import { isValidObjectId } from '../utils/helps';
const { logger } = require('../utils/logger');

mongoConnect()

async function getAll(suid, projectId) {

  if (!isValidObjectId(suid)) {
    throw invalidObjectIdError('id');
  }

  if (!isValidObjectId(projectId)) {
    throw invalidObjectIdError('projectId');
  }

  try {
    const project = await Project.findOne({ integrator: suid, _id: projectId }, { assignedTo: 1, _id: 0 }).populate({
      path: 'assignedTo.id',
      select: 'first_name last_name fcm secure_url role'
    });

    if (!project) {
      throw new HttpError('Project not found for the given integrator ID', 404);
    }

    return project.assignedTo;
  } catch (error) {
    logger.error(error);
    if (error instanceof HttpError) throw error;
    throw new Error('An unexpected error occurred. Please try again.');
  }
}

async function addOne(suid, body) {
  const { user_id, projectId } = body;
  if (!isValidObjectId(suid)) {
    throw invalidObjectIdError('id');
  }

  if (!isValidObjectId(projectId)) {
    throw invalidObjectIdError('projectId');
  }

  try {
    const project = await Project.findOneAndUpdate(
      { integrator: suid, _id: projectId },
      { $push: { assignedTo: { id: user_id } } },
      { new: true }
    );

    const createdDocument = project?.assignedTo[project?.assignedTo?.length - 1];

    return createdDocument;
  } catch (error) {
    console.error(error);
    if (error instanceof HttpError) throw error;
    throw new Error('An unexpected error occurred. Please try again.');
  }
}

async function removeOne(suid, projectId, id) {
  if (!isValidObjectId(suid)) {
    throw invalidObjectIdError('suid');
  }

  if (!isValidObjectId(id)) {
    throw invalidObjectIdError('id');
  }

  if (!isValidObjectId(projectId)) {
    throw invalidObjectIdError('projectId');
  }

  try {
    const project = await Project.findOneAndUpdate(
      { integrator: suid, _id: projectId },
      { $pull: { assignedTo: { _id: id } } },
      { new: true }
    );

    if (!project) {
      throw new HttpError('Project not found for the given integrator ID', 404);
    }

    return true;
  } catch (error) {
    logger.error(error);
    if (error instanceof HttpError) throw error;
    throw new Error('An unexpected error occurred. Please try again.');
  }
}

export { getAll, removeOne, addOne };
