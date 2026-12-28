import type { MigrationFn } from '../migrate.js';

// This migration encrypts existing TOTP secrets at rest.
// It requires the TOTP_ENCRYPTION_KEY env var to be set.
// If no users have TOTP enabled, it's a no-op.
export const up: MigrationFn = async (queryFn) => {
  // Check if any users have TOTP secrets that need encryption
  const result = await queryFn(
    `SELECT id, totp_secret FROM users WHERE totp_secret IS NOT NULL AND totp_secret != ''`
  );

  if (result.rows.length === 0) {
    console.log('  No TOTP secrets to encrypt.');
    return;
  }

  const encryptionKey = process.env.TOTP_ENCRYPTION_KEY;
  if (!encryptionKey) {
    throw new Error(
      'TOTP_ENCRYPTION_KEY environment variable is required to encrypt existing TOTP secrets. ' +
      'Set it to a 64-character hex string (32 bytes) before running this migration.'
    );
  }

  // Dynamically import crypto utilities (they'll be created in the TOTP encryption task)
  const { encrypt } = await import('../crypto.js');

  for (const row of result.rows) {
    // Skip if already encrypted (encrypted format contains colons: iv:ciphertext:tag)
    if (row.totp_secret.includes(':')) {
      console.log(`  Skipping user ${row.id} — secret appears already encrypted.`);
      continue;
    }

    const encrypted = encrypt(row.totp_secret);
    await queryFn(
      `UPDATE users SET totp_secret = $1 WHERE id = $2`,
      [encrypted, row.id]
    );
  }

  console.log(`  Encrypted ${result.rows.length} TOTP secret(s).`);
};
