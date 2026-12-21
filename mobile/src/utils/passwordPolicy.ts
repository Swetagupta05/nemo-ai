export type PasswordStrengthLabel = 'Weak' | 'Fair' | 'Good' | 'Strong';

export interface PasswordValidationResult {
  valid: boolean;
  score: PasswordStrengthLabel;
  strengthStep: 1 | 2 | 3 | 4;
  errors: string[];
  guidance: string;
}

const COMMON_PASSWORDS = new Set([
  'password1234',
  'password12345',
  'password123456',
  '123456789012',
  '1234567890123',
  '012345678901',
  'qwertyuiop12',
  'qwerty123456',
  'letmein12345',
  'welcome12345',
  'admin1234567',
  'iloveyou1234',
  'abcdefghijkl',
  'passphrase12',
  'nemoai123456',
]);

function hasSequentialRun(input: string, runLen = 5): boolean {
  const s = input.toLowerCase();
  let asc = 1;
  let desc = 1;
  for (let i = 1; i < s.length; i++) {
    const prev = s.charCodeAt(i - 1);
    const curr = s.charCodeAt(i);
    asc = curr - prev === 1 ? asc + 1 : 1;
    desc = prev - curr === 1 ? desc + 1 : 1;
    if (asc >= runLen || desc >= runLen) return true;
  }
  return false;
}

export function evaluatePasswordPolicy(
  password: string,
  email?: string,
  name?: string
): PasswordValidationResult {
  const errors: string[] = [];
  const lower = password.toLowerCase();

  if (password.length < 12) {
    errors.push('Use at least 12 characters. A longer, unique passphrase is harder to guess.');
  }
  if (password.length > 128) {
    errors.push('Password must be 128 characters or fewer.');
  }
  if (password.length > 0 && password.trim().length === 0) {
    errors.push('Password cannot be only whitespace.');
  }
  if (COMMON_PASSWORDS.has(lower)) {
    errors.push('This password is too common. Choose a unique multi-word passphrase.');
  }
  if (/(.)\1{4,}/.test(password)) {
    errors.push('Avoid repeating the same character many times in a row.');
  }
  if (hasSequentialRun(password, 5)) {
    errors.push('Avoid predictable sequences like 12345 or abcde.');
  }
  if (/^\d+$/.test(password)) {
    errors.push('Avoid using only numbers. Mix words, letters, or symbols.');
  }

  if (email) {
    const localPart = email.split('@')[0]?.trim().toLowerCase();
    if (localPart && localPart.length >= 4 && lower.includes(localPart)) {
      errors.push('Password should not contain your email address.');
    }
  }
  if (name) {
    const cleanedName = name.trim().toLowerCase();
    if (cleanedName.length >= 4 && lower.includes(cleanedName)) {
      errors.push('Password should not contain your name.');
    }
  }

  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbolOrSpace = /[^A-Za-z0-9]/.test(password);
  const wordCount = password.trim().split(/\s+/).filter(Boolean).length;

  let points = 0;
  if (password.length >= 12) points += 2;
  if (password.length >= 16) points += 2;
  if (hasLower && hasUpper) points += 1;
  if (hasDigit) points += 1;
  if (hasSymbolOrSpace || wordCount >= 3) points += 1;

  const valid = errors.length === 0;
  let score: PasswordStrengthLabel = 'Weak';
  let strengthStep: 1 | 2 | 3 | 4 = 1;

  if (!valid || points <= 2) {
    score = 'Weak';
    strengthStep = 1;
  } else if (points === 3) {
    score = 'Fair';
    strengthStep = 2;
  } else if (points <= 5) {
    score = 'Good';
    strengthStep = 3;
  } else {
    score = 'Strong';
    strengthStep = 4;
  }

  const guidance =
    errors[0] ??
    (score === 'Strong'
      ? 'Strong passphrase! Easy for you to remember, hard to guess.'
      : 'Good start — adding a 3rd word or symbol makes it even stronger.');

  return { valid, score, strengthStep, errors, guidance };
}
