import axios from 'axios';

export const TOKEN_KEY = 'parking_token';
export const USER_KEY = 'parking_user';
// Fired when the server rejects the stored session (expired, revoked, or account disabled).
export const SESSION_EXPIRED_EVENT = 'parking:session-expired';

const api = axios.create({
  // Production builds receive VITE_API_URL. The combined container uses same-origin /api.
  baseURL: import.meta.env.VITE_API_URL || '/api'
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const sentToken = Boolean(error.config?.headers?.Authorization);
    const isAuthEndpoint = /^\/?auth\//.test(error.config?.url || '');
    if (error.response?.status === 401 && sentToken && !isAuthEndpoint) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: error.response.data?.message }));
    }
    return Promise.reject(error);
  }
);

export default api;
