import { getAccessToken, setAccessToken, clearAccessToken } from './authToken';
import axios from "axios"

const BASE_URL = import.meta.env.MODE === "development"?"http://localhost:5001/api" : "/api";

const api = axios.create({
    baseURL: BASE_URL,
    withCredentials: true,
})
let refreshPromise = null;

api.interceptors.request.use((config) => {
  try { config.headers['X-Timezone'] = localStorage.getItem('timeZone') || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
  catch { config.headers['X-Timezone'] = 'UTC'; }
  const token = getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Handle expired token globally
api.interceptors.response.use(
  (response) => response,
  async (error) => {
  const config = error.config;
  const url = config?.url || '';
  const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/signup') || url.includes('/auth/refresh');
  if (error.response?.status === 401 && config && !config._retry && !isAuthEndpoint) {
    config._retry = true;
    try {
      refreshPromise ||= axios.post(`${BASE_URL}/auth/refresh`, {}, { withCredentials: true }).finally(() => { refreshPromise = null; });
      const response = await refreshPromise;
      setAccessToken(response.data.token);
      config.headers.Authorization = `Bearer ${response.data.token}`;
      return api(config);
    } catch {
      clearAccessToken();
      window.location.assign('/login');
    }
  }
  return Promise.reject(error)
  }
)

export default api;
