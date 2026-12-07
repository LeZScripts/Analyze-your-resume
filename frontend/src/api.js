import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";
export const api = axios.create({ baseURL });

export function sessionInfo() {
  return JSON.parse(sessionStorage.getItem("matcher-account") || "null");
}

api.interceptors.request.use(config => {
  const account = sessionInfo();
  if (account) config.headers.Authorization = `Bearer ${account.token}`;
  return config;
});

