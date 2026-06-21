'use server';

import crypto from 'node:crypto';
import { getCurrentUser, recordRecentTable } from '../../lib/auth';
import { redirect } from 'next/navigation';

function normalizeTableId(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function openTable(formData: FormData): Promise<void> {
  const tableId = normalizeTableId(String(formData.get('tableId') ?? ''));

  if (!tableId) {
    redirect('/lobby');
  }

  const currentUser = await getCurrentUser();
  if (currentUser) {
    recordRecentTable(currentUser.id, tableId);
  }

  redirect(`/table/${tableId}`);
}

export async function createTable(_formData: FormData): Promise<void> {
  const tableId = `table-${crypto.randomUUID().slice(0, 8)}`;

  const currentUser = await getCurrentUser();
  if (currentUser) {
    recordRecentTable(currentUser.id, tableId);
  }

  redirect(`/table/${tableId}`);
}