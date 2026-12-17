import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

function getProcessEnv(key) {
  return typeof process !== 'undefined' && process.env ? process.env[key] : undefined;
}

const rawConfig = {
  apiKey:
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_FIREBASE_API_KEY) ||
    getProcessEnv('VITE_FIREBASE_API_KEY') ||
    getProcessEnv('NEXT_PUBLIC_FIREBASE_API_KEY') ||
    getProcessEnv('REACT_APP_FIREBASE_API_KEY') ||
    '',
  authDomain:
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_FIREBASE_AUTH_DOMAIN) ||
    getProcessEnv('VITE_FIREBASE_AUTH_DOMAIN') ||
    getProcessEnv('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN') ||
    getProcessEnv('REACT_APP_FIREBASE_AUTH_DOMAIN') ||
    '',
  projectId:
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_FIREBASE_PROJECT_ID) ||
    getProcessEnv('VITE_FIREBASE_PROJECT_ID') ||
    getProcessEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID') ||
    getProcessEnv('REACT_APP_FIREBASE_PROJECT_ID') ||
    '',
  storageBucket:
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_FIREBASE_STORAGE_BUCKET) ||
    getProcessEnv('VITE_FIREBASE_STORAGE_BUCKET') ||
    getProcessEnv('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET') ||
    getProcessEnv('REACT_APP_FIREBASE_STORAGE_BUCKET') ||
    '',
  messagingSenderId:
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID) ||
    getProcessEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') ||
    getProcessEnv('NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID') ||
    getProcessEnv('REACT_APP_FIREBASE_MESSAGING_SENDER_ID') ||
    '',
  appId:
    (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_FIREBASE_APP_ID) ||
    getProcessEnv('VITE_FIREBASE_APP_ID') ||
    getProcessEnv('NEXT_PUBLIC_FIREBASE_APP_ID') ||
    getProcessEnv('REACT_APP_FIREBASE_APP_ID') ||
    '',
};

export const REQUIRED_FIREBASE_ENV_VARS = [
  ['apiKey', 'VITE_FIREBASE_API_KEY'],
  ['authDomain', 'VITE_FIREBASE_AUTH_DOMAIN'],
  ['projectId', 'VITE_FIREBASE_PROJECT_ID'],
  ['storageBucket', 'VITE_FIREBASE_STORAGE_BUCKET'],
  ['messagingSenderId', 'VITE_FIREBASE_MESSAGING_SENDER_ID'],
  ['appId', 'VITE_FIREBASE_APP_ID'],
];

export const missingEnvVars = REQUIRED_FIREBASE_ENV_VARS
  .filter(([configKey]) => !String(rawConfig[configKey] || '').trim())
  .map(([, envName]) => envName);

export const app = getApps().length > 0 ? getApp() : initializeApp(rawConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
