import { statusFromError } from '../utils/httpError';
import { v2 as cloudinary } from 'cloudinary';
import { logger } from '../utils/logger';
import { createDocument, getDocuments, removeDocument } from '../services/projectDocument';
const { NextResponse } = require('next/server');
import { getUserSession } from '@/utils/generateToken';
import { assertDocumentFileSize, releaseEntitlement, reserveEntitlement } from '../services/entitlements';

export const config = {
  api: { bodyParser: false }
};

const canManageDocuments = (user) => user?.role !== 'guest';

cloudinary.config({
  cloud_name: process.env.NEXT_PUBLIC_CLOUD_NAME,
  api_key: process.env.NEXT_PUBLIC_CLOUD_API_KEY,
  api_secret: process.env.NEXT_PUBLIC_CLOUD_SECRETE
});

const ALLOWED_FILE_TYPES = new Map([
  ['image/jpeg', 'Image'],
  ['image/png', 'Image'],
  ['image/webp', 'Image'],
  ['image/gif', 'Image'],
  ['image/heic', 'Image'],
  ['image/heif', 'Image'],
  ['application/pdf', 'Pdf'],
  ['application/msword', 'Word'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Word']
]);

const deleteCloudinaryAsset = async (document) => {
  if (!document?.public_id) return;

  const resourceTypes = document.resource_type
    ? [document.resource_type]
    : document.document_type?.toLowerCase() === 'image'
      ? ['image', 'raw']
      : ['raw', 'image'];

  for (const resourceType of resourceTypes) {
    const result = await cloudinary.uploader.destroy(document.public_id, {
      resource_type: resourceType,
      invalidate: true
    });
    if (result.result !== 'not found') return;
  }
};

export const POST = async (req) => {
  let uploadReserved = false;
  try {
    const user = await getUserSession(req);

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!canManageDocuments(user)) {
      return NextResponse.json({ error: 'You do not have permission to manage project documents' }, { status: 403 });
    }

    const formData = await req.formData();

    const documentName = formData.get('document_name');
    const id = formData.get('id');

    const file = formData.get('file');
    if (!file || file.size === 0) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const documentType = ALLOWED_FILE_TYPES.get(file.type);
    if (!documentType) {
      return NextResponse.json(
        { error: 'Only JPEG, PNG, WebP, GIF, HEIC, PDF, DOC and DOCX files are supported' },
        { status: 400 }
      );
    }
    await assertDocumentFileSize(user.integrator, file.size);
    if (!documentName?.trim()) {
      return NextResponse.json({ error: 'Document name is required' }, { status: 400 });
    }

    const fileBuffer = await file.arrayBuffer();
    const base64Data = Buffer.from(fileBuffer).toString('base64');
    const fileUri = `data:${file.type};base64,${base64Data}`;

    const uploadToCloudinary = () => {
      return new Promise((resolve, reject) => {
        cloudinary.uploader
          .upload(fileUri, {
            folder: 'snatchi_project_uploads',
            resource_type: 'auto',
            invalidate: true
          })
          .then((result) => resolve(result))
          .catch((error) => reject(error));
      });
    };

    await reserveEntitlement(user.integrator, 'monthlyDocumentUploads');
    uploadReserved = true;
    const result = await uploadToCloudinary();

    let data;
    try {
      data = await createDocument(user.integrator, id, {
        document_type: documentType,
        document_name: documentName.trim(),
        public_id: result.public_id,
        secure_url: result.secure_url,
        resource_type: result.resource_type,
        mime_type: file.type,
        bytes: result.bytes || file.size
      });
    } catch (databaseError) {
      await deleteCloudinaryAsset({ public_id: result.public_id, resource_type: result.resource_type }).catch(() => {});
      throw databaseError;
    }

    return NextResponse.json({ data }, { status: 200 });
  } catch (error) {
    if (uploadReserved) {
      const user = await getUserSession(req).catch(() => null);
      if (user?.integrator) await releaseEntitlement(user.integrator, 'monthlyDocumentUploads').catch(() => {});
    }
    console.error(error);
    return NextResponse.json({ success: false, error: error.message || 'Something went wrong', code: error.code, details: error.details }, { status: error.statusCode || 500 });
  }
};

export const GET = async (req) => {
  try {
    const user = await getUserSession(req);

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const url = new URL(req.url);
    const id = url.searchParams.get('id');

    const results = await getDocuments(user.integrator, id);
    return NextResponse.json({ data: results }, { status: 200 });
  } catch (error) {
    logger.error(error);
    return NextResponse.json({ success: false, error: error.message }, { status: statusFromError(error) });
  }
};

export const DELETE = async (req) => {
  try {
    const user = await getUserSession(req);

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const projectId = url.searchParams.get('projectId');

    if (!canManageDocuments(user)) {
      return NextResponse.json({ error: 'You do not have permission to manage project documents' }, { status: 403 });
    }

    const deleted = await removeDocument(user.integrator, projectId, id);
    try {
      await deleteCloudinaryAsset(deleted);
    } catch (cloudinaryError) {
      logger.error('Document removed from project, but Cloudinary cleanup failed', cloudinaryError);
    }
    return NextResponse.json({ success: true, data: true }, { status: 200 });
  } catch (error) {
    logger.error(error);
    return NextResponse.json({ success: false, error: error.message }, { status: statusFromError(error) });
  }
};
