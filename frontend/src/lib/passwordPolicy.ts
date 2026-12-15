export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 100;

export interface PasswordRule {
  id: "length" | "maxLength" | "uppercase" | "number" | "special";
  label: string;
  message: string;
  test: (password: string) => boolean;
}

/**
 * Mirrors the backend password schema so the forms can give instant feedback
 * before a request is sent. Keep the two rulesets in sync.
 */
export const PASSWORD_RULES: PasswordRule[] = [
  {
    id: "length",
    label: `At least ${PASSWORD_MIN_LENGTH} characters`,
    message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
    test: (password) => password.length >= PASSWORD_MIN_LENGTH,
  },
  {
    id: "maxLength",
    label: `At most ${PASSWORD_MAX_LENGTH} characters`,
    message: `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`,
    test: (password) => password.length <= PASSWORD_MAX_LENGTH,
  },
  {
    id: "uppercase",
    label: "At least one uppercase letter (A-Z)",
    message: "Password must include at least one uppercase letter.",
    test: (password) => /[A-Z]/.test(password),
  },
  {
    id: "number",
    label: "At least one number (0-9)",
    message: "Password must include at least one number.",
    test: (password) => /[0-9]/.test(password),
  },
  {
    id: "special",
    label: "At least one special character (e.g. !@#$%^&*)",
    message: "Password must include at least one special character.",
    test: (password) => /[^A-Za-z0-9]/.test(password),
  },
];

export const PASSWORD_POLICY_SUMMARY =
  `Use ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} characters with at least one uppercase letter, one number, and one special character.`;

export function getPasswordValidationError(password: string): string | null {
  return PASSWORD_RULES.find((rule) => !rule.test(password))?.message ?? null;
}

export function isPasswordValid(password: string): boolean {
  return getPasswordValidationError(password) === null;
}
