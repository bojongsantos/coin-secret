export const AVATARS = ["/avatars/bull.webp", "/avatars/bear.webp", "/avatars/whale.webp"] as const;

export function isAvatarPreset(value: unknown): value is typeof AVATARS[number] {
  return AVATARS.some((path) => path === value);
}

export function profileImage(value: unknown): string | null {
  if (isAvatarPreset(value)) return value;
  return typeof value === "string" && value.length <= 90000 &&
    /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : null;
}
