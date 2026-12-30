import { create } from 'zustand';

const STORAGE_KEY = 'sidebar-wide';

// Menu de gauche large (icônes et noms) ou étroit (icônes seules) ; le choix est gardé sur cet appareil.
const useSidebarStore = create((set) => ({
  wide: localStorage.getItem(STORAGE_KEY) === 'true',
  setWide: (wide) => {
    localStorage.setItem(STORAGE_KEY, String(wide));
    set({ wide });
  },
}));

export default useSidebarStore;
