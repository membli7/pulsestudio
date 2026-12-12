// Exercise the real signal handler portably, including on Windows where
// child.kill('SIGTERM') forcibly terminates rather than delivering a signal.
await import('../../scripts/start-local-server.mjs');
process.on('message', message => {
  if (message === 'shutdown') {
    process.emit('SIGTERM');
    process.send({ event: 'shutdown-requested' });
  }
});
