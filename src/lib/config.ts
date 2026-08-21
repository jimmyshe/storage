import { getCfEnv } from './cf';
import { User } from '@/types';
import { getDb } from './cf';
import { users as usersTable } from '@/db/schema';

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

/**
 * 读取家庭成员列表。Fail closed:D1 故障向上抛;空表说明首次部署
 * 尚未初始化,抛错引导执行 npm run db:seed——绝不回退到任何默认凭据。
 */
export async function getUsers(): Promise<User[]> {
  const db = getDb();
  const rows = await db.select().from(usersTable).all();
  if (!rows || rows.length === 0) {
    throw new Error('用户表为空:请先运行 npm run db:seed 初始化家庭成员');
  }
  return rows.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.displayName,
    pin: r.pin || undefined,
    avatar: r.avatar,
  }));
}

export async function getUserById(id: string): Promise<User | null> {
  const allUsers = await getUsers();
  return allUsers.find((u) => u.id === id) || null;
}

export async function verifyUserPin(userId: string, pin: string): Promise<User | null> {
  const user = await getUserById(userId);
  if (!user) return null;
  // If no PIN is configured on user, allow direct login
  if (!user.pin || user.pin.trim() === '') return user;
  if (user.pin.trim() === pin.trim()) return user;
  return null;
}
