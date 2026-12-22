import { create } from 'zustand'
export const command = create<{ action: string; send: (action: string) => void }>((set) => ({
  action: '',
  send: (action) => set({ action }),
}))
