/**
 * PII (Personally Identifiable Information) Detection Patterns
 *
 * Lazy-initialized to save ~0.5ms on page load. The regex array is
 * compiled on first call to `containsPII()`.
 */
let _piiPatterns: RegExp[] | null = null;

export function getPiiPatterns(): RegExp[] {
  if (_piiPatterns) return _piiPatterns;
  _piiPatterns = [
    // Financial - we SKIP fields that might contain payment info
    /credit.?card/i,
    /card.?number/i,
    /cvv/i,
    /ccv/i,
    /cvc/i,
    /account.?number/i,
    /routing.?number/i,
    /bank.?account/i,

    // Authentication - we SKIP password and credential fields
    /password/i,
    /passwd/i,
    /secret/i,
    /pin/i,
    /token/i,
    /api.?key/i,

    // Identity documents - we SKIP government ID fields
    /ssn/i,
    /social.?security/i,
    /tax.?id/i,
    /national.?id/i,
    /passport/i,
    /driver.?licen[sc]e/i,

    // Contact information - we SKIP contact fields
    /e.?mail/i,
    /phone/i,
    /mobile/i,
    /cell/i,
    /address/i,
    /zip.?code/i,
    /postal/i,

    // Personal information - we SKIP personal data fields
    /birth.?da/i,
    /dob/i,
    /age/i,
    /gender/i,
    /salary/i,
    /income/i,

    // International password variants (Dutch/French/German/Spanish)
    /wachtwoord/i,        // Dutch: password
    /mot.?de.?passe/i,    // French: mot de passe
    /kennwort/i,          // German: password
    /passwort/i,          // German: password
    /contrase[ñn]a/i,     // Spanish: contraseña

    // International banking identifiers
    /\biban\b/i,          // International Bank Account Number
    /\bswift\b/i,         // SWIFT code
    /\bbic\b/i,           // Bank Identifier Code

    // Dutch-specific identifiers
    /\bbsn\b/i,           // Dutch: Burgerservicenummer (citizen service number)
    /sofi.?nummer/i,      // Dutch: old social-fiscal number
  ];
  return _piiPatterns;
}

/**
 * Check if a field name/ID contains PII patterns
 * Returns TRUE if we should SKIP this field (not track it)
 */
export function containsPII(text: string | undefined): boolean {
  if (!text) return false;
  if (text.length > 500) return false; // Avoid regex DoS on very long strings
  return getPiiPatterns().some(pattern => pattern.test(text));
}
