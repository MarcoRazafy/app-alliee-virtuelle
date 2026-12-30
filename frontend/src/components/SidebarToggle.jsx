import useSidebarStore from '../store/sidebarStore';
import { IconPanelClose, IconPanelOpen } from './icons';

/** Bouton du menu de gauche : l'élargit (icônes et noms) ou le rétrécit (icônes seules). Sur téléphone, le menu a déjà son bouton ☰. */
export default function SidebarToggle() {
  const wide = useSidebarStore((s) => s.wide);
  const setWide = useSidebarStore((s) => s.setWide);
  const label = wide ? 'Rétrécir le menu' : 'Élargir le menu';
  return (
    <button type="button" className="sidebar-toggle" onClick={() => setWide(!wide)} aria-expanded={wide} aria-label={label} title={label}>
      {wide ? <IconPanelClose /> : <IconPanelOpen />}
      {wide && <span>Rétrécir</span>}
    </button>
  );
}
