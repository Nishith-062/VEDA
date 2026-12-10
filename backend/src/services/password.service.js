import bcrypt from "bcryptjs";

const SALT_ROUNDS = 10;
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$/;

export const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72; // bcrypt ignores everything after 72 bytes

// Returns an error message, or null if the password is acceptable.
export const validatePassword = (plain) => {
  if (typeof plain !== "string" || plain.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (Buffer.byteLength(plain, "utf8") > MAX_PASSWORD_BYTES) {
    return "Password is too long.";
  }
  return null;
};

export const hashPassword = (plain) => bcrypt.hash(plain, SALT_ROUNDS);

// Checks a login attempt against the stored password.
// Accounts created before passwords were hashed still hold plain text; those match by
// direct comparison and come back with needsRehash so the caller can upgrade them.
export const verifyPassword = async (plain, stored) => {
  if (typeof plain !== "string" || typeof stored !== "string" || !stored) {
    return { ok: false, needsRehash: false };
  }
  if (BCRYPT_HASH.test(stored)) {
    return { ok: await bcrypt.compare(plain, stored), needsRehash: false };
  }
  const ok = plain === stored;
  return { ok, needsRehash: ok };
};
