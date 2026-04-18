import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import {
  INITIAL_PRODUCTS,
  ADMIN_USER,
  defaultCategories,
} from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, 'data');
const dbPath = path.join(dataDir, 'kopishop.db');

let dbInstance = null;

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'customer',
      auth_provider TEXT NOT NULL DEFAULT 'local',
      google_sub TEXT UNIQUE,
      avatar_url TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

    CREATE TABLE IF NOT EXISTS categories (
      name TEXT PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      intensity INTEGER NOT NULL DEFAULT 3,
      image TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_email TEXT NOT NULL COLLATE NOCASE,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_user_email ON orders(user_email);
  `);
}

function runDataMigrations(db) {
  const current = Number(db.pragma('user_version', { simple: true })) || 0;
  if (current >= 4) return;

  const tx = db.transaction(() => {
    if (current < 3) {
      // v3: ensure DB prices match the PHP seed catalog (also includes your +₱50 request).
      const update = db.prepare('UPDATE products SET price = ? WHERE id = ?');
      for (const p of INITIAL_PRODUCTS) {
        update.run(Number(p.price), String(p.id));
      }
    }

    if (current < 4) {
      // v4: remove legacy demo user if present.
      db.prepare('DELETE FROM users WHERE email = ? COLLATE NOCASE').run('demo@kopishop.test');
    }

    db.pragma('user_version = 4');
  });

  tx();
}

function seedIfEmpty(db) {
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM users').get();
  if (c > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (email, name, password_hash, role, auth_provider, google_sub, avatar_url)
    VALUES (@email, @name, @password_hash, @role, @auth_provider, @google_sub, @avatar_url)
  `);
  const insertCat = db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)');
  const insertProduct = db.prepare(`
    INSERT INTO products (id, name, category, description, notes, price, intensity, image)
    VALUES (@id, @name, @category, @description, @notes, @price, @intensity, @image)
  `);

  const tx = db.transaction(() => {
    for (const name of defaultCategories()) insertCat.run(name);
    for (const p of INITIAL_PRODUCTS) insertProduct.run(p);
    insertUser.run({
      email: ADMIN_USER.email.toLowerCase(),
      name: ADMIN_USER.name,
      password_hash: bcrypt.hashSync(ADMIN_USER.password, 10),
      role: ADMIN_USER.role,
      auth_provider: 'local',
      google_sub: null,
      avatar_url: null,
    });
  });

  tx();
}

export function getDb() {
  if (!dbInstance) {
    fs.mkdirSync(dataDir, { recursive: true });
    dbInstance = new Database(dbPath);
    dbInstance.pragma('journal_mode = WAL');
    migrate(dbInstance);
    seedIfEmpty(dbInstance);
    runDataMigrations(dbInstance);
  }
  return dbInstance;
}

export function rowToPublicUser(row) {
  if (!row) return null;
  return {
    name: row.name,
    email: row.email,
    role: row.role === 'admin' ? 'admin' : 'customer',
    type: row.auth_provider === 'google' ? 'google' : 'local',
    avatar: row.avatar_url || '',
  };
}

function ensureCategory(db, name) {
  db.prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)').run(name);
}

export function listProducts() {
  const db = getDb();
  return db.prepare('SELECT * FROM products ORDER BY rowid DESC').all().map(productFromRow);
}

function productFromRow(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    notes: row.notes,
    price: row.price,
    intensity: row.intensity,
    image: row.image,
  };
}

export function findProductById(id) {
  const row = getDb().prepare('SELECT * FROM products WHERE id = ?').get(id);
  return row ? productFromRow(row) : null;
}

export function insertProduct(product) {
  const db = getDb();
  ensureCategory(db, product.category);
  db.prepare(`
    INSERT INTO products (id, name, category, description, notes, price, intensity, image)
    VALUES (@id, @name, @category, @description, @notes, @price, @intensity, @image)
  `).run(product);
  return findProductById(product.id);
}

export function updateProduct(id, patch) {
  const db = getDb();
  const current = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!current) return null;
  if (patch.category) ensureCategory(db, patch.category);
  const next = {
    id,
    name: patch.name !== undefined ? patch.name : current.name,
    category: patch.category !== undefined ? patch.category : current.category,
    description: patch.description !== undefined ? patch.description : current.description,
    notes: patch.notes !== undefined ? patch.notes : current.notes,
    price: patch.price !== undefined ? patch.price : current.price,
    intensity: patch.intensity !== undefined ? patch.intensity : current.intensity,
    image: patch.image !== undefined ? patch.image : current.image,
  };
  db.prepare(`
    UPDATE products SET
      name = @name,
      category = @category,
      description = @description,
      notes = @notes,
      price = @price,
      intensity = @intensity,
      image = @image
    WHERE id = @id
  `).run(next);
  return findProductById(id);
}

export function deleteProduct(id) {
  getDb().prepare('DELETE FROM products WHERE id = ?').run(id);
}

export function listCategories() {
  return getDb().prepare('SELECT name FROM categories ORDER BY name COLLATE NOCASE').all().map((r) => r.name);
}

export function addCategory(name) {
  getDb().prepare('INSERT OR IGNORE INTO categories (name) VALUES (?)').run(name);
}

export function deleteCategory(name) {
  getDb().prepare('DELETE FROM categories WHERE name = ?').run(name);
}

export function categoryInUse(name) {
  const row = getDb().prepare('SELECT 1 AS x FROM products WHERE category = ? LIMIT 1').get(name);
  return Boolean(row);
}

export function findUserByEmail(email) {
  return getDb().prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);
}

export function listUsers() {
  return getDb().prepare('SELECT * FROM users ORDER BY email COLLATE NOCASE').all();
}

export function createLocalUser({ name, email, password, role = 'customer' }) {
  const db = getDb();
  const hash = bcrypt.hashSync(password, 10);
  db.prepare(`
    INSERT INTO users (email, name, password_hash, role, auth_provider, google_sub, avatar_url)
    VALUES (?, ?, ?, ?, 'local', NULL, NULL)
  `).run(email.toLowerCase(), name, hash, role);
  return findUserByEmail(email);
}

export function verifyLocalCredentials(email, password) {
  const row = findUserByEmail(email);
  if (!row || row.auth_provider !== 'local' || !row.password_hash) return null;
  if (!bcrypt.compareSync(password, row.password_hash)) return null;
  return row;
}

export function upsertGoogleUser({ sub, email, name, picture }) {
  const db = getDb();
  const emailLower = email.toLowerCase();

  const bySub = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(sub);
  if (bySub) {
    db.prepare(`
      UPDATE users SET email = ?, name = ?, avatar_url = ?, auth_provider = 'google' WHERE id = ?
    `).run(emailLower, name, picture || null, bySub.id);
    return findUserByEmail(emailLower);
  }

  const byEmail = findUserByEmail(emailLower);
  if (byEmail) {
    if (byEmail.auth_provider === 'google' || !byEmail.password_hash) {
      db.prepare(`
        UPDATE users SET google_sub = ?, name = ?, avatar_url = ?, auth_provider = 'google' WHERE id = ?
      `).run(sub, name, picture || null, byEmail.id);
      return findUserByEmail(emailLower);
    }
    const err = new Error('Email already registered with a password. Log in with email first.');
    err.status = 409;
    throw err;
  }

  db.prepare(`
    INSERT INTO users (email, name, password_hash, role, auth_provider, google_sub, avatar_url)
    VALUES (?, ?, NULL, 'customer', 'google', ?, ?)
  `).run(emailLower, name, sub, picture || null);
  return findUserByEmail(emailLower);
}

export function updateLocalProfile(email, { name, password }) {
  const row = findUserByEmail(email);
  if (!row) return null;
  if (name !== undefined) {
    getDb().prepare('UPDATE users SET name = ? WHERE id = ?').run(name, row.id);
  }
  if (password && password.length > 0) {
    const hash = bcrypt.hashSync(password, 10);
    getDb().prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, row.id);
  }
  return findUserByEmail(email);
}

export function deleteUserByEmail(email) {
  const key = email.toLowerCase();
  const db = getDb();
  db.prepare('DELETE FROM orders WHERE user_email = ? COLLATE NOCASE').run(key);
  db.prepare('DELETE FROM users WHERE email = ? COLLATE NOCASE').run(key);
}

export function setUserRole(email, role) {
  getDb().prepare('UPDATE users SET role = ? WHERE email = ? COLLATE NOCASE').run(role, email.toLowerCase());
}

export function listOrdersForUser(email) {
  const rows = getDb()
    .prepare('SELECT payload FROM orders WHERE user_email = ? COLLATE NOCASE ORDER BY created_at DESC')
    .all(email.toLowerCase());
  return rows.map((r) => JSON.parse(r.payload));
}

export function insertOrder(email, order) {
  getDb()
    .prepare('INSERT INTO orders (id, user_email, payload, created_at) VALUES (?, ?, ?, ?)')
    .run(order.id, email.toLowerCase(), JSON.stringify(order), order.createdAt);
}

export function deleteOrdersForUser(email) {
  getDb().prepare('DELETE FROM orders WHERE user_email = ? COLLATE NOCASE').run(email.toLowerCase());
}

export function listAllOrdersFlattened() {
  const rows = getDb()
    .prepare('SELECT user_email, payload FROM orders ORDER BY created_at DESC')
    .all();
  return rows.map((r) => ({
    ...JSON.parse(r.payload),
    _key: r.user_email,
  }));
}
