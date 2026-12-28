import crypto from 'node:crypto';
import { query } from './db.js';
import { hashPassword } from './auth.js';
import { createServiceLogger } from './utils/logger.js';

const log = createServiceLogger('seed');

/** Create the initial admin user from environment variables or generated credentials. */
export async function seedAdmin(): Promise<void> {
  const isProduction = process.env.NODE_ENV === 'production';
  const hasAdminEmail = !!process.env.ADMIN_EMAIL;
  const hasAdminPassword = !!process.env.ADMIN_PASSWORD;

  if (isProduction && (!hasAdminEmail || !hasAdminPassword)) {
    log.fatal({}, 'ADMIN_EMAIL and ADMIN_PASSWORD environment variables are required in production');
    process.exit(1);
  }

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@example.com';
  let adminPassword: string;

  if (hasAdminPassword) {
    adminPassword = process.env.ADMIN_PASSWORD!;
  } else {
    // Generate a random password instead of using a well-known default
    adminPassword = crypto.randomBytes(16).toString('base64url');
    log.warn({ password: adminPassword }, 'No ADMIN_PASSWORD set. Generated random admin password (development only)');
  }

  const MIN_PASSWORD_LENGTH = 12;
  if (adminPassword.length < MIN_PASSWORD_LENGTH) {
    if (isProduction) {
      log.fatal({ minLength: MIN_PASSWORD_LENGTH }, 'Admin password too short');
      process.exit(1);
    }
    log.warn({ minLength: MIN_PASSWORD_LENGTH }, 'Admin password should be longer');
  }

  const adminCheck = await query('SELECT * FROM users WHERE email = $1', [adminEmail]);
  if ((adminCheck.rowCount ?? 0) === 0) {
    const hash = await hashPassword(adminPassword);
    await query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)',
      [adminEmail, hash, 'admin']
    );
    log.info({ email: adminEmail }, 'Admin user created');
  }
}
