import axios from 'axios';

const TOKEN_KEY = 'claimlens.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL ?? ''}/api`,
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && tokenStore.get()) {
      tokenStore.clear();
      window.dispatchEvent(new Event('claimlens:logout'));
    }
    return Promise.reject(err);
  },
);

export function errorMessage(err, fallback = 'Something went wrong') {
  const data = err?.response?.data?.error;
  if (data?.details?.length) return `${data.message}: ${data.details.map((d) => `${d.path} ${d.message}`).join(', ')}`;
  return data?.message ?? err?.message ?? fallback;
}

// Receipts need the auth header, so they are fetched as blobs and shown via object URLs.
export async function fetchReceiptBlob(claimId) {
  const res = await api.get(`/claims/${claimId}/receipt`, { responseType: 'blob' });
  return res.data;
}
