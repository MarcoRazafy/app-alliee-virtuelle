import { useEffect, useState } from 'react';

// Largeur réelle d'un élément, suivie quand elle change. Sert aux graphiques SVG :
// dessinés à leur vraie taille, leurs textes restent lisibles sur mobile.
// Renvoie une ref « callback » : l'élément peut n'apparaître qu'une fois les données chargées.
export default function useElementWidth(fallback) {
  const [node, setNode] = useState(null);
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return [setNode, width];
}
