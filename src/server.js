import express from 'express';
import { tenantResolver } from './middleware/tenant.js';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { sessionMiddleware } from './middleware/session.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { socialRouter } from './routes/social.js';
import worker from '../../worker/index.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const app = express();

app.set('trust proxy', true);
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

// Rate limiting scoped per tenant and IP
const apiLimiter = rateLimit({
  windowMs: 60_000,
  max: 100,
  keyGenerator: (req) => {
    // req.params.tenant is populated by tenantResolver (merged params)
    const tenant = req.params?.tenant || '';
    return `${req.ip}-${tenant}`;
  },
});
app.use('/api/:tenant', apiLimiter);

// Existing middlewares (keep order: json, tenant, session, routers, static, fallback)
app.use(express.json({ limit: '32kb' }));
app.use(tenantResolver);
app.use(sessionMiddleware);

// API routers (mergeParams to capture :tenant)
app.use('/api/:tenant/auth', authRouter);
app.use('/api/:tenant/health', healthRouter);
app.use('/api/:tenant/social', socialRouter);

// Serve static assets (Vite build) and fallback to index.html
app.use(express.static(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist')));


// Fallback to worker for any other request (frontend routing)
app.use(async (req, res, next) => {
  try {
    const env = { tenantId: res.locals.tenantId };
    const request = new Request(`http://${req.headers.host}${req.originalUrl}`, {
      method: req.method,
      headers: req.headers,
      body: ['GET','HEAD','OPTIONS'].includes(req.method) ? undefined : JSON.stringify(req.body),
    });
    const response = await worker.fetch(request, env);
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
