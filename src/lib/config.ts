import fs from 'fs';
import path from 'path';
import { User } from '@/types';

const CONFIG_PATH = path.join(process.cwd(), 'config', 'users.json');

const DEFAULT_USERS: User[] = [
  { id: 'dad', username: 'dad', displayName: '爸爸', pin: '1234', avatar: '👨' },
  { id: 'mom', username: 'mom', displayName: '妈妈', pin: '1234', avatar: '👩' },
  { id: 'kid', username: 'kid', displayName: '宝贝', pin: '1234', avatar: '🧒' },
];

export function getUsers(): User[] {
  try {
    if (!fs.existsSync(CONFIG_PATH)) {
      const configDir = path.dirname(CONFIG_PATH);
      if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
      }
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULT_USERS, null, 2), 'utf-8');
      return DEFAULT_USERS;
    }
    const content = fs.readFileSync(CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return DEFAULT_USERS;
  } catch (error) {
    console.error('Failed to read users.json, using defaults:', error);
    return DEFAULT_USERS;
  }
}

export function getUserById(id: string): User | null {
  const users = getUsers();
  return users.find((u) => u.id === id) || null;
}

export function verifyUserPin(userId: string, pin: string): User | null {
  const user = getUserById(userId);
  if (!user) return null;
  // If no PIN is configured on user, allow any login
  if (!user.pin || user.pin.trim() === '') return user;
  if (user.pin.trim() === pin.trim()) return user;
  return null;
}
