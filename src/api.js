// Base del servidor: vacía en la web (mismo origen). En la app Android, el
// deploy de Vercel (VITE_API_BASE al hacer `npm run build:android`).
export function apiUrl(path) {
  return (import.meta.env?.VITE_API_BASE ?? '') + path;
}
