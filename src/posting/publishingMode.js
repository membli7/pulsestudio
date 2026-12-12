export function publishingMode() {
  const mode = process.env.POPPY_PUBLISHING_MODE || 'local-browser';
  if (!['local-browser', 'companion'].includes(mode)) throw new Error('POPPY_PUBLISHING_MODE must be local-browser or companion.');
  return mode;
}
