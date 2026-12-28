import { query } from '../db.js';
import { DEMO_USER_EMAIL } from '../middleware/demo-protection.js';
import dotenv from 'dotenv';

dotenv.config();

const reset2FA = async () => {
  const email = process.argv[2];

  if (!email) {
    console.error('Usage: npx tsx src/scripts/reset-2fa.ts <email>');
    process.exit(1);
  }

  if (email === DEMO_USER_EMAIL) {
    console.error('Cannot reset 2FA for demo user');
    process.exit(1);
  }

  try {
    const existing = await query('SELECT id, totp_enabled FROM users WHERE email = $1', [email]);
    if ((existing.rowCount ?? 0) === 0) {
      console.error('User not found');
      process.exit(1);
    }

    if (!existing.rows[0].totp_enabled) {
      console.log(`2FA is not enabled for: ${email}`);
      process.exit(0);
    }

    await query(
      'UPDATE users SET totp_secret = NULL, totp_enabled = FALSE, backup_codes = NULL, token_valid_after = NOW() WHERE email = $1',
      [email]
    );

    console.log(`2FA reset for: ${email}`);
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

reset2FA();
