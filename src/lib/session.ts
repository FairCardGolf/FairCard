import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "faircard_manager_session";
export const SESSION_DAYS = 14;

export type ManagerSession = {
  id: string;
  username: string;
  email: string;
  course_name: string;
};

function getSecretKey() {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SESSION_SECRET is not configured");
    }
    return new TextEncoder().encode("faircard-dev-session-secret-change-me");
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(manager: ManagerSession) {
  return new SignJWT({
    id: manager.id,
    username: manager.username,
    email: manager.email,
    course_name: manager.course_name,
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
    return {
      id: payload.id,
      username: payload.username,
      email: payload.email,
      course_name: payload.course_name,
    };
  } catch {
    return null;
  }
}
