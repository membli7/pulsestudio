import express from 'express';
import { tenantResolver } from './middleware/tenant.js';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import { sessionMiddleware } from './middleware/session.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { socialRouter } from './routes/social.js';
import { isAuthenticated } from './middleware/auth.js';
import { aiRouter } from './routes/ai.js';
import { messagesRouter } from './routes/messages.js';
import { postsRouter } from './routes/posts.js';
import { ideasRouter } from './routes/ideas.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();

// Trust only the immediate reverse proxy (e.g., nginx, cloudflare)
app.set('trust proxy', 1);

// Abort if required secrets are missing
if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET environment variable is required');
  process.exit(1);
}
if (!process.env.SESSION_SECRET) {
  console.error('SESSION_SECRET environment variable is required');
  process.exit(1);
}

// Strict Helmet configuration (CSP + HSTS)
app.use(
  helmet.contentSecurityPolicy({
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "https:", "data:", "blob:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", "data:"],
    },
  }),
  helmet.hsts({ maxAge: 31536000, includeSubDomains: true })
);

// Middleware stack – JSON parser first, then tenant resolution, then session
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());
app.use(tenantResolver);
app.use(sessionMiddleware);

// Rate limiting – now after tenantResolver so we have res.locals.tenantId
app.use('/api/:tenant', (req, res, next) => {
  const tenantKey = res.locals?.tenantId || req.params?.tenant || '';
  const limiter = rateLimit({
    windowMs: 60_000,
    max: 100,
    keyGenerator: () => `${req.ip}-${tenantKey}`,
  });
  return limiter(req, res, next);
});

// Public routes
app.use('/api/:tenant/auth', authRouter);
app.use('/api/:tenant/health', healthRouter);

// Protected routes – require authentication
app.use('/api/:tenant/social', isAuthenticated, socialRouter);
app.use('/api/:tenant/ai', isAuthenticated, aiRouter);
app.use('/api/:tenant/messages', isAuthenticated, messagesRouter);

// Serve static assets (Vite build) and fallback to index.html for SPA routing
app.use(
  express.static(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist')
  )
);

// Fallback to worker for any other request (e.g., legacy API routes still handled by worker)
app.use(async (req, res, next) => {
  try {
    const env = { tenantId: res.locals.tenantId };
    const request = new Request(`http://${req.headers.host}${req.originalUrl}`, {
      method: req.method,
      headers: req.headers,
      body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
        ? undefined
        : JSON.stringify(req.body),
    });
    const response = await (await import('../../worker/index.js')).default.fetch(
      request,
      env
    );
    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    const buf = await response.arrayBuffer();
    res.end(Buffer.from(buf));
  } catch (e) {
    console.error('Worker error:', e);
    res.status(500).send('Internal Server Error');
  }
});

export default app;
