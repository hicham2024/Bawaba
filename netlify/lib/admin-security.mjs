import { createHash, timingSafeEqual } from 'node:crypto';

// Admin credentials belong in the request header, never in the URL or body logs.
export function authorizedAdmin(req, expected){
  const actual = req.headers.get('x-admin-key');
  if(typeof actual !== 'string' || !actual || actual.length > 1024 || typeof expected !== 'string' || !expected) return false;
  const digest = value => createHash('sha256').update(value, 'utf8').digest();
  return timingSafeEqual(digest(actual), digest(expected));
}

// Prevent intermediaries or browsers from caching customer/admin responses.
export function withAdminSecurity(handler){
  return async (...args) => {
    const response = await handler(...args);
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
  };
}
