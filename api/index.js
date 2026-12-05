/**
 * Vercel serverless entry point.
 *
 * `npm run build:vercel` compiles the TypeScript app into `dist/` first; this
 * file simply hands every request to the compiled Express app. Static assets
 * under /static are served by Vercel's CDN (see vercel.json), so they never
 * reach this function.
 */
'use strict';

const app = require('../dist/app').default;

module.exports = app;
