// Bundles the phone app (client/) into dist/app.client.js and dist/app.html for the Worker.
import { build } from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('dist', { recursive: true });
await build({
  entryPoints: ['client/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  outfile: 'dist/app.client.js',
});
const css = fs.readFileSync('client/styles.css', 'utf8');
const html = fs.readFileSync('client/index.html', 'utf8').replace('/*STYLES*/', () => css);
fs.writeFileSync('dist/app.html', html);
console.log('built dist/app.client.js + dist/app.html');
