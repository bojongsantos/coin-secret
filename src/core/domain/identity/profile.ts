/** CoinSecret displays this name in-app. The verified email remains the login ID. */
export function profileName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().normalize("NFC").replace(/ +/g, " ");
  if (name.length < 2 || name.length > 80 || !/[\p{L}\p{N}]/u.test(name)) return null;
  if (/[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) return null;
  return name;
}

export const passwordLength = { min: 10, max: 128 } as const;

export function passwordChangeIssue(current: unknown, next: unknown) {
  if (typeof current !== "string" || !current || current.length > passwordLength.max) return "INVALID_PASSWORD";
  if (typeof next !== "string" || !next.trim() || next.length < passwordLength.min || next.length > passwordLength.max) {
    return "INVALID_NEW_PASSWORD";
  }
  // Better Auth normalizes passwords before hashing. Preserve spaces and case.
  if (current.normalize("NFKC") === next.normalize("NFKC")) return "PASSWORD_REUSED";
  return null;
}
