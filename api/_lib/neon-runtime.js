import { Pool } from 'pg';
import { betterAuth } from 'better-auth';
import { betterAuthDatabaseSchema } from './better-auth-schema-config.js';
import { makeAdminUserLookup } from './admin-user-lookup.js';

export function createNeonRuntime(env = process.env) {
  if (env.CLEANAIR_NEON_API_ENABLED !== 'true') throw new Error('Neon API not enabled');
  if (env.VERCEL_ENV === 'production') throw new Error('Neon cutover not authorized for production');
  if (!env.DATABASE_URL || !env.BETTER_AUTH_URL || !env.BETTER_AUTH_SECRET ||
      env.BETTER_AUTH_SECRET.length < 32) throw new Error('Incomplete Neon configuration');
  let origin;
  try {
    const u = new URL(env.BETTER_AUTH_URL);
    const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    if ((u.protocol !== 'https:' && !(local && env.NODE_ENV !== 'production')) ||
        u.username || u.password || u.search || u.hash || u.pathname !== '/')
      throw new Error('invalid');
    origin = u.origin;
  } catch { throw new Error('Invalid BETTER_AUTH_URL'); }
  const pool = new Pool({
    connectionString: env.DATABASE_URL, max: 3,
    connectionTimeoutMillis: 5000, idleTimeoutMillis: 15000,
    statement_timeout: 10000, allowExitOnIdle: true,
  });
  pool.on('error', () => console.error('Neon idle connection error'));
  const auth = betterAuth({
    database: pool, secret: env.BETTER_AUTH_SECRET,
    baseURL: origin, trustedOrigins: [origin],
    emailAndPassword: { enabled: true,
      disableSignUp: env.CLEANAIR_ALLOW_SIGNUP !== 'true',
      minPasswordLength: 8 },
    ...betterAuthDatabaseSchema,
  });
  const query = (sql, values) => pool.query(sql, values);
  return { pool, auth, query, allowedOrigins: [origin],
    getSession: request => auth.api.getSession({ headers: request.headers }),
    findUser: makeAdminUserLookup(query) };
}
let singleton;
export function getNeonRuntime() {
  return singleton ?? (singleton = createNeonRuntime());
}
