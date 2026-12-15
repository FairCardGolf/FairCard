import bcrypt from "bcryptjs";

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

let dummyHash: Promise<string> | null = null;

/** Equalize timing when the account row is missing (login enumeration). */
export async function burnPasswordCheck(password: string) {
  dummyHash ??= bcrypt.hash("faircard-manager-timing-equalizer", 12);
  await bcrypt.compare(password, await dummyHash);
}
