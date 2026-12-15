/**
 * Shared Manager Hub password rules (signup, reset, change).
 */
export const MANAGER_PASSWORD_MIN_LENGTH = 8;

export function validateManagerPassword(password: string): string | null {
  if (!password) return "Password is required.";
  if (password.length < MANAGER_PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${MANAGER_PASSWORD_MIN_LENGTH} characters.`;
  }
  return null;
}

export function passwordsMatch(password: string, confirm: string): boolean {
  return password === confirm;
}
