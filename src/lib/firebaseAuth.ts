import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

const hasConfig = Boolean(firebaseConfig?.apiKey && firebaseConfig?.projectId);

const app = hasConfig
  ? getApps().length > 0
    ? getApps()[0]
    : initializeApp(firebaseConfig)
  : null;

const auth = app ? getAuth(app) : null;

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function isGoogleAuthAvailable(): boolean {
  return Boolean(auth);
}

export function initGoogleAuthListener(
  onSignOutDetected?: () => void,
): () => void {
  if (!auth) return () => {};
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user && !isSigningIn) {
      cachedAccessToken = null;
      onSignOutDetected?.();
    }
  });
}

export async function signInWithGoogleAccountPicker(): Promise<{
  user: User;
  accessToken: string | null;
  idToken: string;
}> {
  if (!auth) {
    throw new Error('Google Sign-In is not configured in this environment.');
  }
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;
    const idToken = await result.user.getIdToken();
    cachedAccessToken = accessToken;
    return {
      user: result.user,
      accessToken,
      idToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  if (auth) {
    await signOut(auth).catch(() => {});
  }
}
