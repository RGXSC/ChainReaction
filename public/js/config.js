/* =========================================================================
   CHAIN REACTION — Firebase configuration
   -------------------------------------------------------------------------
   Paste the web-app config from the Firebase console here:
   Project settings > General > Your apps > Web app > "SDK setup and
   configuration" > Config. These values are not secrets: they identify the
   project, and the Firestore security rules (firestore.rules) are what
   protect the data.

   While apiKey is still "PASTE-…", every page runs in LOCAL DEMO MODE:
   the data lives in this browser only (several tabs of the same browser can
   play together), which is how the game is tested without a project.
   Add ?backend=local to any URL to force that mode on a configured site.
   ========================================================================= */
export const FIREBASE_CONFIG = {
  apiKey: 'PASTE-YOUR-API-KEY',
  authDomain: 'PASTE.firebaseapp.com',
  projectId: 'PASTE',
  storageBucket: 'PASTE.firebasestorage.app',
  messagingSenderId: 'PASTE',
  appId: 'PASTE'
};

/* The short address shown on the seat cards and in the seat links. Any of
   the project's own addresses is replaced by it; elsewhere (a local test)
   the page's own address is kept. Fill in once the project exists. */
export const PUBLIC_HOST = '';
export const PROJECT_HOSTS = [];
