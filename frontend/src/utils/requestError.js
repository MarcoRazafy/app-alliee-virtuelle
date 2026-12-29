/** Message clair pour une requête API (axios) qui a échoué, au lieu d'un message général. */
export function requestErrorMessage(err, fallback) {
  const serverMessage = err?.response?.data?.error;
  if (typeof serverMessage === 'string' && serverMessage.trim()) return serverMessage;
  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return `${fallback} : la connexion est trop lente, la demande a été abandonnée. Réessayez.`;
  }
  const status = err?.response?.status;
  if (!status) return `${fallback} : le serveur est injoignable. Vérifiez votre connexion internet puis réessayez.`;
  if (status === 413) return `${fallback} : les données envoyées sont trop lourdes (essayez un logo plus léger).`;
  if (status >= 502 && status <= 504) {
    return `${fallback} : le serveur ne répond pas pour le moment (mise à jour possible). Réessayez dans une minute.`;
  }
  return `${fallback} (erreur ${status}).`;
}
