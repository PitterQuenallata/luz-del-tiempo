// URL de la web pública, para los enlaces «Ver en la web» del panel.
// En producción se define VITE_WEB_URL; en desarrollo la web corre en el 5173.
export const WEB_URL =
  (import.meta.env.VITE_WEB_URL as string | undefined) ??
  (import.meta.env.DEV ? 'http://localhost:5173' : 'https://laluzdeltiempo.bolivia.bo');
