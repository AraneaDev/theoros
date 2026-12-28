import { query } from '../db.js';
import { hashPassword } from '../auth.js';
import { validatePasswordStrength } from '../utils/validation.js';
import { DEMO_USER_EMAIL } from '../middleware/demo-protection.js';
import dotenv from 'dotenv';

dotenv.config();

const resetPassword = async () => {
  const args = process.argv.slice(2);
  const email = args[0];
  const password = args[1];

  if (!email || !password) {
    console.error('Usage: npx tsx src/scripts/reset-password.ts <email> <new-password>');
    process.exit(1);
  }

  if (email === DEMO_USER_EMAIL) {
    console.error('Cannot reset password for demo user');
    process.exit(1);
  }

  const passwordCheck = validatePasswordStrength(password);
  if (!passwordCheck.valid) {
    console.error(`Invalid password: ${passwordCheck.error}`);
    process.exit(1);
  }

  try {
    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if ((existing.rowCount ?? 0) === 0) {
      console.error('User not found');
      process.exit(1);
    }

    const hash = await hashPassword(password);
    await query('UPDATE users SET password_hash = $1, totp_secret = NULL, totp_enabled = FALSE, backup_codes = NULL WHERE email = $2', [hash, email]);

    console.log(`Password reset and 2FA cleared for: ${email}`);
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

resetPassword();
