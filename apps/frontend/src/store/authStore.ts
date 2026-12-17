import { create } from 'zustand';
import { UserRole } from '@ems/shared';

interface User {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  address?: string;
  phoneNumber?: string;
  isHead?: boolean;
  isDean?: boolean;
  canSwitchDemoPortal?: boolean;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setUser: (user: User | null) => void;
  setLoading: (isLoading: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  setUser: (user) => set({ user, isAuthenticated: !!user, isLoading: false }),
  setLoading: (isLoading) => set({ isLoading }),
  logout: () => set({ user: null, isAuthenticated: false, isLoading: false }),
}));
