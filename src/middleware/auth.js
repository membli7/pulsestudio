// Authentication middleware – protects all routes after it
import jwt from 'jsonwebtoken';

export function isAuthenticated(req, res, next) {
  // Session takes precedence – set in auth callback
  if (req.session?.user?.id) {
    res.locals.user = req.session.user;
    return next();
  }

  // Otherwise try JWT cookie
  const token = req.cookies?.auth;
  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      res.locals.user = { id: payload.userId, email: payload.email, tenant: payload.tenant };
      return next();
    } catch {
      // fall through to unauthenticated
    }
  }
  return res.status(401).json({ error: 'Not authenticated', code: 'unauthenticated' });
}
