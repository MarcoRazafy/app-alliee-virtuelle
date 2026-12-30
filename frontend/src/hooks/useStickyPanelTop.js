import { useLayoutEffect } from 'react';

/**
 * Tient à jour `--panel-top` : l'espace entre le haut de l'écran et un panneau « sticky ».
 * Le panneau commence sous l'en-tête, puis remonte quand la page défile. La hauteur visible
 * change donc pendant le défilement, et le CSS seul ne peut pas la connaître.
 */
export default function useStickyPanelTop(ref) {
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return undefined;
    let frame = 0;
    let last = null;

    function measure() {
      frame = 0;
      const rect = panel.getBoundingClientRect();
      // Avec le zoom de l'application, la mesure est agrandie alors que les px du CSS ne le sont pas.
      const scale = panel.offsetHeight ? rect.height / panel.offsetHeight : 1;
      const top = Math.max(0, Math.round(rect.top / scale));
      if (top === last) return;
      last = top;
      panel.style.setProperty('--panel-top', `${top}px`);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }

    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    // L'en-tête peut passer sur deux lignes, et le zoom change la taille de la page.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(document.body);
    const header = document.querySelector('.shell-header');
    if (header) observer?.observe(header);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, [ref]);
}
