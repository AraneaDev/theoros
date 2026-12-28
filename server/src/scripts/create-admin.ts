import { query } from '../db.js';
import { hashPassword } from '../auth.js';
import dotenv from 'dotenv';

dotenv.config();

const createAdmin = async () => {
  const args = process.argv.slice(2);
  const email = args[0];
  const password = args[1];

  if (!email || !password) {
    console.error('Usage: npx tsx src/scripts/create-admin.ts <email> <password>');
    process.exit(1);
  }

  try {
    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if ((existing.rowCount ?? 0) > 0) {
      console.error('User already exists');
      process.exit(1);
    }

    const hash = await hashPassword(password);
    await query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)',
      [email, hash, 'admin']
    );

    console.log(`Admin created: ${email}`);
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

createAdmin();