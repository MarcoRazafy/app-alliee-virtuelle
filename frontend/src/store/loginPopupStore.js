import { create } from 'zustand';

const useLoginPopupStore = create((set) => ({
  birthday: 'idle',
  setBirthday: (birthday) => set({ birthday }),
  newYear: 'idle',
  setNewYear: (newYear) => set({ newYear }),
}));

export default useLoginPopupStore;
