const CLINIC_API = 'https://tmc-copino-mwos-api.vercel.app/api';
const LOCAL_DEMO_API = 'http://127.0.0.1:5000/api';
const endpoints = new Map([
  ['/auth/login', 'POST'],
  ['/auth/me', 'GET'],
  ['/auth/logout', 'POST'],
  ['/reports/dashboard', 'GET'],
  ['/ai/recommendations', 'GET'],
  ['/ai/search', 'GET'],
  ['/media-feed/posts', 'GET'],
]);

function configureRequest(request, localDemo) {
  const { route, method, authorization, data, query } = request ?? {};
  if (!endpoints.has(route) || endpoints.get(route) !== method) {
    throw new Error('This action is unavailable in MWOS Desktop.');
  }

  const url = new URL((localDemo ? LOCAL_DEMO_API : CLINIC_API) + route);
  if (route === '/ai/search' && typeof query === 'string') {
    url.searchParams.set('q', query.slice(0, 500));
  }

  const headers = { Accept: 'application/json' };
  if (authorization && route !== '/auth/login') headers.Authorization = authorization;
  const options = { method, headers, redirect: 'error', signal: AbortSignal.timeout(15000) };
  if (route === '/auth/login') {
    headers['Content-Type'] = 'application/json';
    options.body = data;
  }
  return { url, options };
}

async function requestApi(request, localDemo) {
  const { url, options } = configureRequest(request, localDemo);
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);
  return {
    status: data === null && response.ok ? 502 : response.status,
    data: data ?? { message: 'The MWOS server returned an unexpected response.' },
  };
}

module.exports = { requestApi };
