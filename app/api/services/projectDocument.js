import { HttpError, invalidObjectIdError } from '../utils/httpError';
import { documentValidator } from '../validator/user';
import Project from '../models/project';
import { isValidObjectId } from '../utils/helps';
import { mongoConnect } from '@/utils/connectDb';
import { logger } from '../utils/logger';

mongoConnect()

// Engineers may only manage documents on projects they are assigned to; other roles are org-scoped.
async function assertCanManageProjectDocuments(user, projectId) {
  if (!isValidObjectId(projectId)) {
    throw invalidObjectIdError('projectId');
  }

  if (user?.role !== 'engineer') return;

  const isAssigned =
    isValidObjectId(user.id) &&
    (await Project.exists({ integrator: user.integrator, _id: projectId, 'assignedTo.id': user.id }));

  if (!isAssigned) {
    throw new HttpError('You are not assigned to this project', 403);
  }
}

async function getDocuments(suid, projectId) {
  if (!isValidObjectId(suid)) {
    throw invalidObjectIdError('id');
  }

  if (!isValidObjectId(projectId)) {
    throw invalidObjectIdError('projectId');
  }

  try {
    const project = await Project.findOne({ integrator: suid, _id: projectId }, { attachments: 1, _id : 0 });

    if (!project) {
      throw new HttpError('Project not found for the given integrator ID', 404);
    }

    return project.attachments;
  } catch (error) {
    logger.error(error);
    if (error instanceof HttpError) throw error;
    throw new Error('An unexpected error occurred. Please try again.');
  }
}

async function createDocument(suid, projectId, body) {
  if (!isValidObjectId(suid)) {
    throw invalidObjectIdError('id');
  }

  if (!isValidObjectId(projectId)) {
    throw invalidObjectIdError('projectId');
  }

  try {
    const project = await Project.findOneAndUpdate(
      { integrator: suid , _id: projectId },
      { $push: { attachments: body } },
      { new: true }
    );

    if (!project) {
      throw new HttpError('Project not found for the given integrator ID', 404);
    }

    const createdDocument = project.attachments[project.attachments.length - 1];
    
    return createdDocument;
  } catch (error) {
    logger.error(error);
    if (error instanceof HttpError) throw error;
    throw new Error('An unexpected error occurred. Please try again.');
  }
}

async function removeDocument(suid, projectId, id) {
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
    const existingProject = await Project.findOne(
      { integrator: suid, _id: projectId, 'attachments._id': id },
      { attachments: { $elemMatch: { _id: id } } }
    );

    if (!existingProject?.attachments?.length) {
      throw new HttpError('Document not found for the given project', 404);
    }

    const document = existingProject.attachments[0].toObject();
    const project = await Project.findOneAndUpdate(
      { integrator: suid, _id: projectId },
      { $pull: { attachments: { _id: id } } },
      { new: true }
    );

    if (!project) {
      throw new HttpError('Project not found for the given integrator ID', 404);
    }

    return document;
  } catch (error) {
    logger.error(error);
    if (error instanceof HttpError) throw error;
    throw new Error('An unexpected error occurred. Please try again.');
  }
}

export { assertCanManageProjectDocuments, getDocuments, removeDocument, createDocument };
