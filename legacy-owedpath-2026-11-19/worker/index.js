import { DurableObject } from 'cloudflare:workers';
import { handleRequest, VaultCore } from './core.js';

export default { fetch: handleRequest };

export class Vault extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.core = new VaultCore(ctx);
  }

  fetch(request) {
    return this.core.fetch(request);
  }
}
