/* Bundles the parts of the Firebase JS SDK the site uses into one file,
   public/vendor/firebase.js, so the pages load nothing from a CDN and the
   SDK version is pinned by package.json. Run `npm run build:vendor` after
   changing the firebase version. */
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';

const entry = `
export { initializeApp, deleteApp } from 'firebase/app';
export { getAuth, initializeAuth, signInAnonymously, signInWithEmailAndPassword, createUserWithEmailAndPassword,
         signOut, onAuthStateChanged, sendPasswordResetEmail, setPersistence,
         browserSessionPersistence, browserLocalPersistence, inMemoryPersistence } from 'firebase/auth';
export { initializeFirestore, doc, collection, query, where, getDoc, getDocs, setDoc, updateDoc,
         deleteDoc, writeBatch, onSnapshot } from 'firebase/firestore';
`;
mkdirSync('tools/.tmp', { recursive: true });
writeFileSync('tools/.tmp/entry.js', entry);
await build({
  entryPoints: ['tools/.tmp/entry.js'],
  bundle: true, format: 'esm', minify: true, target: 'es2020',
  outfile: 'public/vendor/firebase.js',
  banner: { js: '/* Firebase JS SDK, bundled by tools/build-vendor.mjs - do not edit */' }
});
console.log('public/vendor/firebase.js written');
