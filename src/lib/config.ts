import { getCfEnv } from './cf';
import { User } from '@/types';
import { getDb } from './cf';
import { users as usersTable } from '@/db/schema';

export const DEFAULT_USERS: User[] = [
  { id: 'dad', username: 'dad', displayName: '爸爸', pin: '1234', avatar: '👨' },
  { id: 'mom', username: 'mom', displayName: '妈妈', pin: '1234', avatar: '👩' },
  { id: 'kid', username: 'kid', displayName: '宝贝', pin: '1234', avatar: '🧒' },
];

export function getHouseholdPassword(): string {
  const env = getCfEnv();
  if (env.HOUSEHOLD_PASSWORD && env.HOUSEHOLD_PASSWORD.trim()) {
    return env.HOUSEHOLD_PASSWORD.trim();
  }
  if (process.env.HOUSEHOLD_PASSWORD && process.env.HOUSEHOLD_PASSWORD.trim()) {
    return process.env.HOUSEHOLD_PASSWORD.trim();
  }
  return 'family-secret';
}

export function verifyHouseholdPassword(password: string): boolean {
  if (!password) return false;
  const expected = getHouseholdPassword();
  return password.trim() === expected;
}

export async function getUsers(): Promise<User[]> {
  try {
    const db = getDb();
    const rows = await db.select().from(usersTable).all();
    if (rows && rows.length > 0) {
      return rows.map((r) => ({
        id: r.id,
        username: r.username,
        displayName: r.displayName,
        pin: r.pin || undefined,
        avatar: r.avatar,
      }));
    }
  } catch (err) {
    // Return default fallback when table is not initialized yet
  }
  return DEFAULT_USERS;
}

export async function getUserById(id: string): Promise<User | null> {
  try {
    const allUsers = await getUsers();
    return allUsers.find((u) => u.id === id) || null;
  } catch {
    return null;
  }
}

export async function verifyUserPin(userId: string, pin: string): Promise<User | null> {
  const user = await getUserById(userId);
  if (!user) return null;
  // If no PIN is configured on user, allow direct login
  if (!user.pin || user.pin.trim() === '') return user;
  if (user.pin.trim() === pin.trim()) return user;
  return null;
}
