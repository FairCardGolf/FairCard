import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "faircard_manager_session";
export const SESSION_DAYS = 14;

export type ManagerSession = {
  id: string;
  /** Legacy internal handle — retained for JWT compatibility; not a login id. */
  username: string;
  email: string;
  course_name: string;
  first_name?: string;
  last_name?: string;
  /** Must match managers.session_version; missing claim treated as 1. */
  session_version: number;
};

/**
 * Session cookies are signed with SESSION_SECRET only.
 * There is no hardcoded fallback — missing config fails closed.
 */
export function isSessionSecretConfigured() {
  const secret = process.env.SESSION_SECRET?.trim();
  return Boolean(secret && secret.length >= 32);
}

function getSecretKey() {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) {
    throw new Error(
      "SESSION_SECRET is not configured. Set a long random value in the server environment."
    );
  }
  if (secret.length < 32) {
    throw new Error(
      "SESSION_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32"
    );
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(manager: ManagerSession) {
  return new SignJWT({
    id: manager.id,
    username: manager.username,
    email: manager.email,
    course_name: manager.course_name,
    first_name: manager.first_name ?? "",
    last_name: manager.last_name ?? "",
    session_version: manager.session_version,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string
): Promise<ManagerSession | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (
      typeof payload.id !== "string" ||
      typeof payload.username !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.course_name !== "string"
    ) {
      return null;
    }
    const session_version =
      typeof payload.session_version === "number" &&
      Number.isFinite(payload.session_version)
        ? Math.trunc(payload.session_version)
        : 1;
    return {
      id: payload.id,
      username: payload.username,
      email: payload.email,
      course_name: payload.course_name,
      first_name:
        typeof payload.first_name === "string" ? payload.first_name : "",
      last_name:
        typeof payload.last_name === "string" ? payload.last_name : "",
      session_version,
    };
  } catch {
    return null;
  }
}
