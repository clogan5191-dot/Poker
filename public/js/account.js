// Turns the password into a login key with 600,000 rounds of PBKDF2, here in the browser.
// The password is never sent, and a stolen database would be very slow to guess against.
export async function loginKey(username, password) {
  if (!crypto.subtle) throw new Error('Signing in needs a secure (https) address.');
  const text = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', text.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt: text.encode(`poker-login-v1|${username.trim().toLowerCase()}`) }, material, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
