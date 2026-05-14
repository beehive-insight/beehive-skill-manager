import { create } from "zustand";

export type AppStore = {
  lastProjectId?: string;
  setLastProjectId: (id: string | undefined) => void;
};

export const useAppStore = create<AppStore>((set) => ({
  lastProjectId: undefined,
  setLastProjectId: (id) => set({ lastProjectId: id })
}));

