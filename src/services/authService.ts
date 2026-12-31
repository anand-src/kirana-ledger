import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { auth } from '../lib/firebase';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function mapAuthErrorMessage(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as any).code) : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose a password with at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in the Firebase Console yet. Enable Email/Password under Firebase Console → Authentication → Sign-in method, or sign in with Google.';
    case 'auth/too-many-requests':
      return 'Too many unsuccessful sign-in attempts. Please wait a moment or reset your password.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your internet connection.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  }
}

interface PendingSignupMeta {
  displayName: string;
  shopName: string;
}

let pendingSignupMeta: PendingSignupMeta | null = null;

export function consumePendingSignupMeta(): PendingSignupMeta | null {
  const meta = pendingSignupMeta;
  pendingSignupMeta = null;
  return meta;
}

export async function signInWithGoogle(): Promise<User> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  displayName: string;
  shopName?: string;
}): Promise<User> {
  const cleanDisplayName = params.displayName.trim().slice(0, 120) || 'Shopkeeper';
  const cleanShopName = (params.shopName || '').trim().slice(0, 80) || 'My Kirana Store';
  pendingSignupMeta = {
    displayName: cleanDisplayName,
    shopName: cleanShopName,
  };

  const credential = await createUserWithEmailAndPassword(
    auth,
    params.email.trim(),
    params.password
  );
  if (cleanDisplayName) {
    try {
      await updateProfile(credential.user, {
        displayName: cleanDisplayName,
      });
    } catch {
      // Non-fatal if profile update lags behind auth creation
    }
  }
  return credential.user;
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
}): Promise<User> {
  const credential = await signInWithEmailAndPassword(
    auth,
    params.email.trim(),
    params.password
  );
  return credential.user;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}
