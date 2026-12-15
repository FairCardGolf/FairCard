import { managerDisplayName } from "@/lib/auth/manager-identity";

/** Display helpers for manager hub (no sample data). */

export function displayManagerName(
  input:
    | string
    | {
        firstName?: string | null;
        lastName?: string | null;
        first_name?: string | null;
        last_name?: string | null;
        email?: string | null;
        username?: string | null;
      }
) {
  if (typeof input === "string") {
    return managerDisplayName({ username: input });
  }
  return managerDisplayName({
    firstName: input.firstName ?? input.first_name,
    lastName: input.lastName ?? input.last_name,
    email: input.email,
    username: input.username,
  });
}

export function initialsFromName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "FC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
