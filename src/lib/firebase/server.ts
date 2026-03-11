
import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

let adminApp: App | null = null;

export function getAdminApp() {
  if (adminApp) return adminApp;

  try {
    const serviceAccountKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    if (!serviceAccountKey) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_KEY is missing in environment variables.');
    }

    const serviceAccount = JSON.parse(serviceAccountKey);

    const apps = getApps();
    if (apps.length === 0) {
      adminApp = initializeApp({
        credential: cert(serviceAccount),
      });
    } else {
      adminApp = apps[0];
    }
    return adminApp;
  } catch (error) {
    console.error('Firebase Admin initialization failed:', error);
    throw error;
  }
}

export const getAdminDb = () => getFirestore(getAdminApp());
export const getAdminAuth = () => getAuth(getAdminApp());
