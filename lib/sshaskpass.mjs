// ssh's SSH_ASKPASS helper for SSH projects (lib/remote.js). ssh runs it with its question (a password, a key's
// passphrase, or whether to trust a new host) as the argument; it asks Comedy Harness, which shows the question to the
// user, and prints the answer for ssh. The address and a one-time token come in the environment from the process
// that started ssh; nothing is written anywhere.
const url = process.env.COMEDY_ASKPASS_URL || '';
const token = process.env.COMEDY_ASKPASS_TOKEN || '';
const prompt = process.argv.slice(2).join(' ') || 'Password:';
if (!url || !token) process.exit(1);
try {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, prompt }), signal: AbortSignal.timeout(10 * 60000) });
  const j = await r.json();
  if (typeof j.answer !== 'string') process.exit(1);
  process.stdout.write(`${j.answer}\n`);
  process.exit(0);
} catch { process.exit(1); }
