// Builds ILAW's server into one file for Supabase: supabase/functions/ilaw-ai/index.ts
// Run after any change in src/server: npm run build:server
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'rolldown';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(web, '../supabase/functions/ilaw-ai/index.ts');
mkdirSync(dirname(out), { recursive: true });
await build({ input: resolve(web, 'src/server/edge.ts'), platform: 'neutral', logLevel: 'warn', output: { file: out, format: 'esm', minify: false, codeSplitting: false } });
const code = readFileSync(out, 'utf8');
if (/\bimport\s*[({'"]|\bfrom\s*['"]/.test(code.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').replace(/`[^`]*`|'[^'\n]*'|"[^"\n]*"/g, '""')) || /\b(document|window)\.[a-z]/.test(code)) console.warn('Check: the server file may use something that is not there on the server.');
// The checker in Supabase's editor is for TypeScript; this file is already plain JavaScript.
writeFileSync(out, '// ILAW\'s server for Supabase Edge Functions, name: ilaw-ai. Made by "npm run build:server" from web/src/server: do not edit here.\n// Needs the secret GEMINI_API_KEY (Edge Functions > Secrets). "Verify JWT" must be off: this file checks the sign-in itself.\n// @ts-nocheck\n' + code.replace(/^\/\/#(end)?region.*\n/gm, ''));
console.log(out, Math.round(readFileSync(out).length / 1024) + ' KB');
