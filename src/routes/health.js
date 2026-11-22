import express from 'express';

export const healthRouter = express.Router({ mergeParams: true });

// Simple health check – does not require auth
healthRouter.get('/', (req, res) => {
  res.json({ status: 'ok', tenant: req.params.tenant || 'default' });
});
