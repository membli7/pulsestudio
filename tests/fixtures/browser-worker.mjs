// Synthetic IPC fixture. Never imports Playwright or contacts a platform.
process.on('message', ({ id, method, args }) => {
  if (method === 'shutdown') process.exit(0);
  if (method === 'confirm') process.exit(17); // Simulate a crash after dispatch.
  if (method === 'hang') return;
  if (method === 'inspect') {
    process.send({ id, result: { pid: process.pid, secret: process.env.GOOGLE_CLIENT_SECRET || null } });
    return;
  }
  if (method === 'prepare') {
    process.send({ id, result: { status: 'prepared', review: { id: 'fixture-approval', text: args[2] } } });
    return;
  }
  process.send({ id, result: { status: method === 'close' ? 'closed' : 'manual_action', review: null } });
});
