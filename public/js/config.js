/* =========================================================================
   CHAIN REACTION — Firebase configuration
   -------------------------------------------------------------------------
   Paste the web-app config from the Firebase console here:
   Project settings > General > Your apps > Web app > "SDK setup and
   configuration" > Config. These values are not secrets: they identify the
   project, and the Firestore security rules (firestore.rules) are what
   protect the data.

   Project: chain-reaction-rg (https://chain-reaction-rg.web.app).
   With apiKey set to "PASTE-…", every page runs in LOCAL DEMO MODE: the
   data lives in this browser only (several tabs of the same browser can
   play together). Add ?backend=local to any URL to force that mode on the
   live site. The tests and the offline practice file always use it.
   ========================================================================= */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCBbmzvktFn9B_Bx9X0wsx3FCfk4E6XeHc',
  authDomain: 'chain-reaction-rg.firebaseapp.com',
  projectId: 'chain-reaction-rg',
  storageBucket: 'chain-reaction-rg.firebasestorage.app',
  messagingSenderId: '1037355811497',
  appId: '1:1037355811497:web:6df7e2354da8667fac5fb8'
};

/* The short address shown on the seat cards and in the seat links. Any of
   the project's own addresses is replaced by it; elsewhere (a local test)
   the page's own address is kept. */
export const PUBLIC_HOST = 'chain-reaction-rg.web.app';
export const PROJECT_HOSTS = ['chain-reaction-rg.web.app', 'chain-reaction-rg.firebaseapp.com'];
