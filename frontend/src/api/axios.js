import axios from 'axios';

export const API_BASE = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '' : 'http://localhost:5000');

let tokenGetter = null;
export const setAuthTokenGetter = (fn) => {
  tokenGetter = fn;
};

const api = axios.create({
  baseURL: API_BASE,
});

api.interceptors.request.use(async (config) => {
  if (tokenGetter) {
    const token = await tokenGetter();
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    if (status === 429) {
      error.response.data = {
        ...(error.response.data || {}),
        message: 'Too many attempts, please wait',
      };
    }
    return Promise.reject(error);
  }
);

export default api;
