const LOCAL_API_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);

const isLocalApiUrl = (value: string) => {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `http://${value}`);
    return LOCAL_API_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
};

export const getApiUrl = () => {
  const configuredUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  const hostname = window.location.hostname.toLowerCase();
  const isVercelFrontend = hostname === 'pratofit.com.br'
    || hostname.endsWith('.pratofit.com.br')
    || hostname.endsWith('.vercel.app');

  if (import.meta.env.DEV || !configuredUrl || configuredUrl.startsWith('/')
    || isLocalApiUrl(configuredUrl) || isVercelFrontend) {
    return window.location.origin;
  }

  return configuredUrl;
};
