import crypto from 'node:crypto';
import fs from 'node:fs';
import { cookies } from 'next/headers';
import { getWorkspaceDataFile, getWorkspaceDataDir } from '@poker/shared/persistence';

export type UserRecord = {
  id: string;
  username: string;
  passwordHash: string;
  passwordSalt: string;
  recentTables: string[];
};

const dataDir = getWorkspaceDataDir();
const usersFile = getWorkspaceDataFile('users.json');
const users = new Map<string, UserRecord>();
const sessionSecret = process.env.SESSION_SECRET ?? 'dev-session-secret-change-me';

function ensureDataDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}

function loadUsers() {
  users.clear();

  try {
    if (!fs.existsSync(usersFile)) {
      return;
    }

    const rawUsers = JSON.parse(fs.readFileSync(usersFile, 'utf8')) as UserRecord[];
    for (const user of rawUsers) {
      users.set(user.username.toLowerCase(), {
        ...user,
        recentTables: user.recentTables ?? []
      });
    }
  } catch {
    users.clear();
  }
}

function refreshUsers() {
  loadUsers();
}

function saveUsers() {
  ensureDataDir();
  fs.writeFileSync(usersFile, JSON.stringify([...users.values()], null, 2), 'utf8');
}

loadUsers();

function derivePasswordHash(password: string, salt: string) {
  return crypto.pbkdf2Sync(password, salt, 120_000, 32, 'sha256').toString('hex');
}

function createSignature(value: string) {
  return crypto.createHmac('sha256', sessionSecret).update(value).digest('hex');
}

export function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = derivePasswordHash(password, salt);

  return { salt, passwordHash };
}

export function verifyPassword(password: string, user: UserRecord) {
  const candidateHash = derivePasswordHash(password, user.passwordSalt);
  const candidateBuffer = Buffer.from(candidateHash, 'hex');
  const storedBuffer = Buffer.from(user.passwordHash, 'hex');

  return candidateBuffer.length === storedBuffer.length && crypto.timingSafeEqual(candidateBuffer, storedBuffer);
}

export function findUserByUsername(username: string) {
  refreshUsers();
  return users.get(username.toLowerCase());
}

export function createUser(username: string, password: string) {
  refreshUsers();
  const normalizedUsername = username.trim().toLowerCase();
  const existingUser = users.get(normalizedUsername);

  if (existingUser) {
    throw new Error('Username already exists');
  }

  const { salt, passwordHash } = hashPassword(password);
  const user: UserRecord = {
    id: crypto.randomUUID(),
    username: normalizedUsername,
    passwordHash,
    passwordSalt: salt
    ,
    recentTables: []
  };

  users.set(normalizedUsername, user);
  saveUsers();
  return user;
}

export function createSessionToken(userId: string) {
  const payload = `${userId}.${crypto.randomUUID()}`;
  const signature = createSignature(payload);
  return `${payload}.${signature}`;
}

export function verifySessionToken(token: string | undefined) {
  if (!token) {
    return null;
  }

  const [userId, nonce, signature] = token.split('.');
  if (!userId || !nonce || !signature) {
    return null;
  }

  const payload = `${userId}.${nonce}`;
  const expectedSignature = createSignature(payload);
  const expectedBuffer = Buffer.from(expectedSignature, 'hex');
  const signatureBuffer = Buffer.from(signature, 'hex');

  if (expectedBuffer.length !== signatureBuffer.length || !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)) {
    return null;
  }

  return userId;
}

export async function getCurrentUser() {
  refreshUsers();
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('poker_session')?.value;
  const userId = verifySessionToken(sessionToken);

  if (!userId) {
    return null;
  }

  for (const user of users.values()) {
    if (user.id === userId) {
      return user;
    }
  }

  return null;
}

export function getUserById(userId: string) {
  refreshUsers();
  for (const user of users.values()) {
    if (user.id === userId) {
      return user;
    }
  }

  return null;
}

export function recordRecentTable(userId: string, tableId: string) {
  const user = getUserById(userId);

  if (!user) {
    return;
  }

  const nextRecentTables = [tableId, ...user.recentTables.filter((existingTableId) => existingTableId !== tableId)].slice(0, 5);
  users.set(user.username.toLowerCase(), {
    ...user,
    recentTables: nextRecentTables
  });
  saveUsers();
}
