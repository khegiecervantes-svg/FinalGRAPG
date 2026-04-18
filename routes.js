import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import {
  addCategory,
  categoryInUse,
  createLocalUser,
  deleteCategory,
  deleteOrdersForUser,
  deleteProduct,
  deleteUserByEmail,
  findProductById,
  findUserByEmail,
  insertOrder,
  insertProduct,
  listAllOrdersFlattened,
  listCategories,
  listOrdersForUser,
  listProducts,
  listUsers,
  rowToPublicUser,
  setUserRole,
  updateLocalProfile,
  updateProduct,
  upsertGoogleUser,
  verifyLocalCredentials,
} from './database.js';
import { createSession, getSessionEmail, revokeSession } from './sessions.js';
import { ADMIN_USER } from './seed.js';

const router = Router();

function googleClientId() {
  return (
    process.env.GOOGLE_CLIENT_ID
    || process.env.GOOGLE_OAUTH_CLIENT_ID
    || process.env.VITE_GOOGLE_CLIENT_ID
    || ''
  ).trim();
}

let cachedGoogleAudience = '';
let cachedGoogleClient = null;

function getGoogleVerifier() {
  const audience = googleClientId();
  if (!audience) return { audience: '', client: null };
  if (!cachedGoogleClient || cachedGoogleAudience !== audience) {
    cachedGoogleAudience = audience;
    cachedGoogleClient = new OAuth2Client(audience);
  }
  return { audience, client: cachedGoogleClient };
}

function normalizeRole(role) {
  return role === 'admin' ? 'admin' : 'customer';
}

function authHeaderToken(req) {
  const raw = req.headers.authorization;
  if (!raw || typeof raw !== 'string') return null;
  const [scheme, token] = raw.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

async function getAuthedUser(req) {
  const token = authHeaderToken(req);
  const email = getSessionEmail(token);
  if (!email) return { token: null, row: null };
  const row = findUserByEmail(email);
  if (!row) return { token, row: null };
  return { token, row };
}

function requireAuth(handler) {
  return async (req, res, next) => {
    const { token, row } = await getAuthedUser(req);
    if (!row) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    req.auth = { token, row, user: rowToPublicUser(row) };
    return handler(req, res, next);
  };
}

function requireAdmin(handler) {
  return requireAuth(async (req, res, next) => {
    if (normalizeRole(req.auth.row.role) !== 'admin') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    return handler(req, res, next);
  });
}

function createProductId(name) {
  return (
    String(name || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `item-${Date.now()}`
  );
}

router.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

router.get('/products', (req, res, next) => {
  try {
    res.json({ products: listProducts() });
  } catch (err) {
    next(err);
  }
});

router.post('/products', requireAdmin((req, res, next) => {
  try {
    const {
      id: bodyId,
      name,
      category,
      description = '',
      notes = '',
      price,
      intensity = 3,
      image = '',
    } = req.body || {};

    const categoryName = String(category || '').trim();
    const productName = String(name || '').trim();
    const priceNum = Number(price);

    if (!productName || !categoryName || !Number.isFinite(priceNum)) {
      res.status(400).json({ error: 'name, category, and numeric price are required' });
      return;
    }

    let id = bodyId ? String(bodyId) : createProductId(productName);
    const existingIds = new Set(listProducts().map((p) => p.id));
    if (existingIds.has(id)) id = `${id}-${Date.now()}`;

    const int = Math.min(5, Math.max(1, Math.floor(Number(intensity)) || 3));
    const img =
      String(image).trim()
      || 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80';

    const product = {
      id,
      name: productName,
      category: categoryName,
      description: String(description).trim(),
      notes: String(notes).trim(),
      price: priceNum,
      intensity: int,
      image: img,
    };

    insertProduct(product);
    res.status(201).json({ product: findProductById(id) });
  } catch (err) {
    next(err);
  }
}));

router.put('/products/:id', requireAdmin((req, res, next) => {
  try {
    const productId = req.params.id;
    const {
      name,
      category,
      description,
      notes,
      price,
      intensity,
      image,
    } = req.body || {};

    const current = findProductById(productId);
    if (!current) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const nextName = name !== undefined ? String(name).trim() : current.name;
    const nextCategory = category !== undefined ? String(category).trim() : current.category;
    const nextPrice = price !== undefined ? Number(price) : current.price;

    if (!nextName || !nextCategory || !Number.isFinite(nextPrice)) {
      res.status(400).json({ error: 'Invalid name, category, or price' });
      return;
    }

    const nextIntensity =
      intensity !== undefined
        ? Math.min(5, Math.max(1, Math.floor(Number(intensity)) || 1))
        : current.intensity;

    const nextImage =
      image !== undefined
        ? String(image).trim()
        || 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=80'
        : current.image;

    const updated = updateProduct(productId, {
      name: nextName,
      category: nextCategory,
      description: description !== undefined ? String(description).trim() : undefined,
      notes: notes !== undefined ? String(notes).trim() : undefined,
      price: nextPrice,
      intensity: nextIntensity,
      image: nextImage,
    });

    res.json({ product: updated });
  } catch (err) {
    next(err);
  }
}));

router.delete('/products/:id', requireAdmin((req, res, next) => {
  try {
    deleteProduct(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}));

router.get('/categories', (req, res, next) => {
  try {
    res.json({ categories: listCategories() });
  } catch (err) {
    next(err);
  }
});

router.post('/categories', requireAdmin((req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'name is required' });
      return;
    }
    addCategory(name);
    res.status(201).json({ category: name });
  } catch (err) {
    next(err);
  }
}));

router.delete('/categories/:name', requireAdmin((req, res, next) => {
  try {
    const name = decodeURIComponent(req.params.name);
    if (categoryInUse(name)) {
      res.status(400).json({ error: 'Category is still used by products' });
      return;
    }
    deleteCategory(name);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}));

router.post('/auth/register', (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!name || !email || !password) {
      res.status(400).json({ error: 'name, email, and password are required' });
      return;
    }

    if (findUserByEmail(email)) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    const row = createLocalUser({ name, email, password, role: 'customer' });
    const token = createSession(email);
    res.status(201).json({ token, user: rowToPublicUser(row) });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/login', (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const row = verifyLocalCredentials(email, password);
    if (!row) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    const token = createSession(email);
    res.json({ token, user: rowToPublicUser(row) });
  } catch (err) {
    next(err);
  }
});

router.post('/auth/google', async (req, res, next) => {
  try {
    const credential = String(req.body?.credential || '');
    const { audience, client } = getGoogleVerifier();
    if (!client || !audience) {
      res.status(503).json({ error: 'Google sign-in is not configured on the server (set GOOGLE_CLIENT_ID)' });
      return;
    }
    if (!credential) {
      res.status(400).json({ error: 'credential is required' });
      return;
    }

    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience,
    });
    const payload = ticket.getPayload();
    if (!payload?.email) {
      res.status(400).json({ error: 'Google token did not include an email' });
      return;
    }

    const row = upsertGoogleUser({
      sub: payload.sub,
      email: payload.email,
      name: payload.name || 'Google User',
      picture: payload.picture || '',
    });

    const token = createSession(row.email);
    res.json({ token, user: rowToPublicUser(row) });
  } catch (err) {
    if (err.status === 409) {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
});

async function handleGoogleAccessToken(req, res, next) {
  try {
    const accessToken = String(req.body?.accessToken || '').trim();
    const audience = googleClientId();
    if (!audience) {
      res.status(503).json({ error: 'Google sign-in is not configured on the server (set GOOGLE_CLIENT_ID)' });
      return;
    }
    if (!accessToken) {
      res.status(400).json({ error: 'accessToken is required' });
      return;
    }

    const tokenInfoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
    );
    if (!tokenInfoRes.ok) {
      res.status(401).json({ error: 'Invalid Google access token' });
      return;
    }
    const tokenInfo = await tokenInfoRes.json();
    const tokenAud = String(tokenInfo.aud || tokenInfo.azp || '').trim();
    if (!tokenAud || tokenAud !== audience) {
      res.status(401).json({ error: 'Google token audience mismatch' });
      return;
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!profileRes.ok) {
      res.status(401).json({ error: 'Could not fetch Google profile' });
      return;
    }
    const profile = await profileRes.json();
    const email = String(profile.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Google profile did not include an email' });
      return;
    }

    const row = upsertGoogleUser({
      sub: String(profile.sub || tokenInfo.sub || ''),
      email,
      name: String(profile.name || profile.given_name || 'Google User'),
      picture: String(profile.picture || ''),
    });

    const token = createSession(row.email);
    res.json({ token, user: rowToPublicUser(row) });
  } catch (err) {
    if (err.status === 409) {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
}

// NOTE: Express routing in this project only matches one-segment paths reliably.
// Keep a single-segment alias for the client.
router.post('/auth-google-token', handleGoogleAccessToken);
router.post('/auth/google/token', handleGoogleAccessToken);

router.post('/auth/logout', (req, res, next) => {
  try {
    const token = authHeaderToken(req);
    revokeSession(token);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth((req, res) => {
  res.json({ user: req.auth.user });
}));

router.get('/avatar/:email', async (req, res, next) => {
  try {
    const email = decodeURIComponent(req.params.email || '').toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'email is required' });
      return;
    }
    const row = findUserByEmail(email);
    const remoteUrl = String(row?.avatar_url || '').trim();
    if (!row || row.auth_provider !== 'google' || !remoteUrl) {
      res.status(404).json({ error: 'Avatar not found' });
      return;
    }

    const upstream = await fetch(remoteUrl);
    if (!upstream.ok) {
      res.status(404).json({ error: 'Avatar could not be fetched' });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const body = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(body);
  } catch (err) {
    next(err);
  }
});

router.patch('/me', requireAuth((req, res, next) => {
  try {
    if (req.auth.row.auth_provider !== 'local') {
      res.status(400).json({ error: 'Google accounts can’t update profile here' });
      return;
    }

    const nextName = req.body?.name !== undefined ? String(req.body.name).trim() : null;
    const nextPassword = req.body?.password !== undefined ? String(req.body.password) : null;

    if (nextName !== null && !nextName) {
      res.status(400).json({ error: 'Name cannot be empty' });
      return;
    }

    const email = req.auth.row.email;
    updateLocalProfile(email, {
      name: nextName !== null ? nextName : undefined,
      password: nextPassword && nextPassword.length > 0 ? nextPassword : undefined,
    });

    const row = findUserByEmail(email);
    res.json({ user: rowToPublicUser(row) });
  } catch (err) {
    next(err);
  }
}));

router.delete('/me', requireAuth((req, res, next) => {
  try {
    if (normalizeRole(req.auth.row.role) === 'admin') {
      res.status(400).json({ error: 'Admin account cannot be deleted' });
      return;
    }

    const email = req.auth.row.email;
    deleteUserByEmail(email);
    revokeSession(req.auth.token);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}));

router.get('/orders', requireAuth((req, res, next) => {
  try {
    const email = req.auth.row.email.toLowerCase();
    res.json({ orders: listOrdersForUser(email) });
  } catch (err) {
    next(err);
  }
}));

router.post('/orders', requireAuth((req, res, next) => {
  try {
    const itemsIn = req.body?.items;
    if (!Array.isArray(itemsIn) || itemsIn.length === 0) {
      res.status(400).json({ error: 'items array is required' });
      return;
    }

    const byId = new Map(listProducts().map((p) => [p.id, p]));

    const lines = [];
    let subtotal = 0;
    for (const row of itemsIn) {
      const id = String(row?.id || '');
      const qty = Math.min(99, Math.max(1, Math.floor(Number(row?.qty)) || 1));
      const product = byId.get(id);
      if (!product) {
        res.status(400).json({ error: `Unknown product: ${id}` });
        return;
      }
      const lineTotal = product.price * qty;
      subtotal += lineTotal;
      lines.push({
        id: product.id,
        name: product.name,
        image: product.image,
        unitPrice: product.price,
        qty,
        lineTotal,
      });
    }

    const shipping = subtotal > 0 ? 99 : 0;
    const tax = subtotal > 0 ? subtotal * 0.12 : 0;
    const orderTotal = subtotal + shipping + tax;

    const order = {
      id: `order_${Date.now()}`,
      createdAt: new Date().toISOString(),
      customer: {
        name: req.auth.row.name,
        email: req.auth.row.email,
      },
      items: lines,
      summary: { subtotal, shipping, tax, total: orderTotal },
    };

    insertOrder(req.auth.row.email, order);
    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
}));

router.delete('/orders', requireAuth((req, res, next) => {
  try {
    deleteOrdersForUser(req.auth.row.email);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}));

router.get('/admin/users', requireAdmin((req, res, next) => {
  try {
    res.json({ users: listUsers().map((u) => rowToPublicUser(u)) });
  } catch (err) {
    next(err);
  }
}));

router.patch('/admin/users/:email/role', requireAdmin((req, res, next) => {
  try {
    const targetEmail = decodeURIComponent(req.params.email).toLowerCase();
    if (targetEmail === ADMIN_USER.email.toLowerCase()) {
      res.status(400).json({ error: 'Cannot change primary admin role' });
      return;
    }
    const role = normalizeRole(req.body?.role);
    setUserRole(targetEmail, role);
    const row = findUserByEmail(targetEmail);
    if (!row) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    res.json({ user: rowToPublicUser(row) });
  } catch (err) {
    next(err);
  }
}));

router.delete('/admin/users/:email', requireAdmin((req, res, next) => {
  try {
    const targetEmail = decodeURIComponent(req.params.email).toLowerCase();
    if (targetEmail === ADMIN_USER.email.toLowerCase()) {
      res.status(400).json({ error: 'Cannot delete primary admin' });
      return;
    }
    if (targetEmail === req.auth.row.email.toLowerCase()) {
      res.status(400).json({ error: 'Cannot delete yourself' });
      return;
    }
    deleteUserByEmail(targetEmail);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}));

router.get('/admin/orders', requireAdmin((req, res, next) => {
  try {
    const flat = listAllOrdersFlattened();
    flat.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ orders: flat });
  } catch (err) {
    next(err);
  }
}));

router.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

export default router;
