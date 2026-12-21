export type PasswordStrengthLabel = 'Weak' | 'Fair' | 'Good' | 'Strong';

export interface PasswordValidationResult {
  valid: boolean;
  score: PasswordStrengthLabel;
  strengthStep: 1 | 2 | 3 | 4;
  errors: string[];
  guidance: string;
}

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  'password12345',
  'password123456',
  '12345678',
  '123456789',
  '1234567890',
  '123456789012',
  '0123456789',
  'qwerty123',
  'qwertyuiop',
  'qwerty123456',
  'letmein1',
  'letmein123',
  'welcome1',
  'welcome123',
  'admin123',
  'admin1234',
  'iloveyou',
  'abcdefgh',
  'nemoai123',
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

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long.');
  }
  if (password.length > 128) {
    errors.push('Password must be 128 characters or fewer.');
  }
  if (password.trim().length === 0) {
    errors.push('Password cannot be blank whitespace.');
  }
  if (COMMON_PASSWORDS.has(lower)) {
    errors.push('This password is too common and easily guessed. Choose a stronger password.');
  }
  if (/(.)\1{3,}/.test(password)) {
    errors.push('Avoid repeating the same character many times in a row.');
  }
  if (hasSequentialRun(password, 5)) {
    errors.push('Avoid predictable keyboard or alphabetical/numeric sequences (like 12345 or abcde).');
  }
  if (/^\d+$/.test(password)) {
    errors.push('Avoid using only numbers. Mix letters and symbols into your password.');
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
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  let points = 0;
  if (password.length >= 8) points += 2;
  if (password.length >= 12) points += 2;
  if (hasLower && hasUpper) points += 1;
  if (hasDigit) points += 1;
  if (hasSymbol) points += 1;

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
      ? 'Strong password!'
      : 'Good start — add uppercase, numbers, symbols, or 12+ characters for Strong.');

  return { valid, score, strengthStep, errors, guidance };
}
