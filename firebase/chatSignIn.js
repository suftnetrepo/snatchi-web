import { signInWithCustomToken } from 'firebase/auth';
import { auth } from './index';
import { apiFetch } from '../utils/api';

// Chat is non-blocking: any failure leaves the chat signed out and never affects the Snatchi session.
export const signInChatWithCustomToken = async () => {
  try {
    const response = await apiFetch('/api/chat/token', { method: 'POST' });
    if (!response.ok) return false;

    const body = await response.json();
    const customToken = body?.data?.customToken;
    if (!customToken) return false;

    await signInWithCustomToken(auth, customToken);
    return true;
  } catch {
    return false;
  }
};
