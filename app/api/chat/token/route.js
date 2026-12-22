import { NextResponse } from 'next/server';
import { getUserSession } from '@/utils/generateToken';
import { createChatCustomToken } from '@/app/api/services/firebaseAuthService';
import { statusFromError } from '@/app/api/utils/httpError';
import { logger } from '@/app/api/utils/logger';

const WEB_ROLES = ['admin', 'integrator', 'guest'];
const NO_STORE = { 'Cache-Control': 'private, no-store' };

export const POST = async (req) => {
  try {
    const session = await getUserSession(req);

    if (!session?.email || !WEB_ROLES.includes(session.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
    }

    const displayName = [session.first_name, session.last_name].filter(Boolean).join(' ');
    const customToken = await createChatCustomToken(session.email, displayName);

    return NextResponse.json({ data: { customToken } }, { headers: NO_STORE });
  } catch (error) {
    logger.error(`Chat custom token failed: ${error?.code || error?.name || 'unknown error'}`);
    return NextResponse.json(
      { error: 'Chat sign-in is unavailable' },
      { status: statusFromError(error), headers: NO_STORE }
    );
  }
};
