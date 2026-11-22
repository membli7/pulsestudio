export async function apiHealth() {
  const response = await fetch('/api/health', { headers: { accept: 'application/json' }, cache: 'no-store' });
  if (!response.ok) throw new Error('The encrypted sync service is not reachable right now.');
  return response.json();
}

function authHeaders(token, contentType = 'application/json') {
  return { authorization: `Bearer ${token}`, 'content-type': contentType, accept: 'application/json' };
}

async function readResponse(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.error || (response.status === 401 ? 'The private workspace proof was not accepted.' : 'Sync did not complete. Your local copy is still available.');
    throw new Error(message);
  }
  return body;
}

export async function createRemoteVault(vaultId, token, envelope) {
  return readResponse(await fetch(`/api/v1/vaults/${vaultId}/workspace`, {
    method: 'POST', headers: authHeaders(token), body: JSON.stringify({ payload: JSON.stringify(envelope) }), cache: 'no-store',
  }));
}

export async function pushRemoteVault(vaultId, token, envelope) {
  return readResponse(await fetch(`/api/v1/vaults/${vaultId}/workspace`, {
    method: 'PUT', headers: authHeaders(token), body: JSON.stringify({ payload: JSON.stringify(envelope) }), cache: 'no-store',
  }));
}

export async function pullRemoteVault(vaultId, token) {
  const result = await readResponse(await fetch(`/api/v1/vaults/${vaultId}/workspace`, {
    method: 'GET', headers: authHeaders(token), cache: 'no-store',
  }));
  return JSON.parse(result.payload);
}

export async function deleteRemoteVault(vaultId, token) {
  return readResponse(await fetch(`/api/v1/vaults/${vaultId}/workspace`, {
    method: 'DELETE', headers: authHeaders(token), cache: 'no-store',
  }));
}
