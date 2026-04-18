import dotenv from 'dotenv';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const envPath = path.join(projectRoot, '.env');

dotenv.config({ path: envPath });

getDb();

const app = express();

// Allow base64 image payloads from admin product form previews.
app.use(express.json({ limit: '2mb' }));

// Simple request log for local development.
app.use((req, res, next) => {
  const start = Date.now();
  console.log(`${req.method} ${req.originalUrl}`);
  res.on('finish', () => {
    const ms = Date.now() - start;
    console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`);
  });
  next();
});

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
    return;
  }
  next();
});

// IMPORTANT: In ESM, static imports are evaluated before this file's top-level code.
// We load `.env` above, then dynamically import routes so `process.env` is populated.
const { default: apiRoutes } = await import('./routes.js');
app.use('/api', apiRoutes);

app.use((err, req, res, _next) => {
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Image is too large. Please choose a smaller file.' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const port = Number(process.env.PORT) || 3001;
const server = app.listen(port, () => {
  console.log(`KopiShop API at http://localhost:${port}/api`);
});

// In some environments the process may exit even after listen().
// This lightweight interval guarantees the event loop stays alive while developing.
setInterval(() => {}, 60_000);

server.on('close', () => {
  console.log('KopiShop API server closed');
});
