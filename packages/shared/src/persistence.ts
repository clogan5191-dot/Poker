import fs from 'node:fs';
import path from 'node:path';
import type { TableSnapshot } from './realtime';

function findWorkspaceRoot(startDirectory: string) {
  let currentDirectory = startDirectory;

  while (true) {
    if (fs.existsSync(path.join(currentDirectory, 'pnpm-workspace.yaml'))) {
      return currentDirectory;
    }

    const parentDirectory = path.dirname(currentDirectory);
    if (parentDirectory === currentDirectory) {
      return startDirectory;
    }

    currentDirectory = parentDirectory;
  }
}

export function getWorkspaceDataDir() {
  return path.join(findWorkspaceRoot(process.cwd()), '.data');
}

export function getWorkspaceDataFile(fileName: string) {
  return path.join(getWorkspaceDataDir(), fileName);
}

export function readPersistedRoomSnapshots() {
  const roomsFile = getWorkspaceDataFile('rooms.json');

  if (!fs.existsSync(roomsFile)) {
    return [] as Array<{ tableId: string; snapshot: TableSnapshot }>;
  }

  try {
    return JSON.parse(fs.readFileSync(roomsFile, 'utf8')) as Array<{ tableId: string; snapshot: TableSnapshot }>;
  } catch {
    return [] as Array<{ tableId: string; snapshot: TableSnapshot }>;
  }
}

export function readPersistedRoomSnapshot(tableId: string) {
  return readPersistedRoomSnapshots().find((room) => room.tableId === tableId) ?? null;
}

export function readPersistedUsers() {
  const usersFile = getWorkspaceDataFile('users.json');

  if (!fs.existsSync(usersFile)) {
    return [] as Array<{ id: string; username: string; recentTables: string[] }>;
  }

  try {
    return JSON.parse(fs.readFileSync(usersFile, 'utf8')) as Array<{ id: string; username: string; recentTables: string[] }>;
  } catch {
    return [] as Array<{ id: string; username: string; recentTables: string[] }>;
  }
}