'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createSessionToken, createUser, findUserByUsername, verifyPassword } from '../../lib/auth';

export async function signIn(formData: FormData): Promise<void> {
  const username = String(formData.get('username') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!username || !password) {
    redirect('/login');
  }

  const user = findUserByUsername(username);
  if (!user || !verifyPassword(password, user)) {
    redirect('/login');
  }

  const cookieStore = await cookies();
  cookieStore.set('poker_session', createSessionToken(user.id), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30
  });

  redirect('/lobby');
}

export async function signUp(formData: FormData): Promise<void> {
  const username = String(formData.get('username') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (username.length < 3) {
    redirect('/login');
  }

  if (password.length < 8) {
    redirect('/login');
  }

  try {
    const user = createUser(username, password);
    const cookieStore = await cookies();
    cookieStore.set('poker_session', createSessionToken(user.id), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 30
    });
  } catch {
    redirect('/login');
  }

  redirect('/lobby');
}