/* Builds dist/chain-reaction-practice.html: the practice mode (one link
   against three bots) in ONE file that opens by double-click, offline - to
   send to participants before a session. `npm run build:practice` */
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
/* offline: no Firebase project inside the file, the local backend only */
const offline = { name:'offline-config', setup(b){
  b.onLoad({ filter:/[\\/]js[\\/]config\.js$/ }, () => ({ loader:'js',
    contents:"export const FIREBASE_CONFIG = { apiKey: 'PASTE-OFFLINE' }; export const PUBLIC_HOST = ''; export const PROJECT_HOSTS = [];" }));
} };
const r = await build({
  entryPoints: ['public/js/play.js'], bundle: true, format: 'iife', write: false, target: 'es2020',
  external: ['../vendor/firebase.js'], legalComments: 'none', plugins: [offline]
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('public/play.html', 'utf8')
  .replace(/<title>[^<]*<\/title>/, '<title>Chain Reaction — practice</title>')
  .replace('<script type="module" src="js/play.js"></script>',
           '<script>window.CR_SOLO_ONLY = true;</script>\n<script>\n' + js + '\n</script>');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/chain-reaction-practice.html', html);
console.log('dist/chain-reaction-practice.html written');
