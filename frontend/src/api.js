import axios from "axios";

export const api = axios.create({ baseURL: "http://127.0.0.1:8000" });

export function sessionInfo() {
  return JSON.parse(sessionStorage.getItem("matcher-account") || "null");
}

api.interceptors.request.use(config => {
  const account = sessionInfo();
  if (account) config.headers.Authorization = `Bearer ${account.token}`;
  return config;
});

