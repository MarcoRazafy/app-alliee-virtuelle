import { create } from 'zustand';

const useLoginPopupStore = create((set) => ({
  birthday: 'idle',
  setBirthday: (birthday) => set({ birthday }),
}));

export default useLoginPopupStore;
