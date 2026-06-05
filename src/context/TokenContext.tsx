'use client';

import React, { createContext, useContext } from 'react';
import { useCfToken, TokenInfo, VerificationInfo } from '@/hooks/useCfToken';

interface TokenContextType {
  tokens: TokenInfo[];
  activeToken: TokenInfo | null;
  verification: VerificationInfo | null;
  isLoading: boolean;
  isValidating: boolean;
  refreshTokens: () => Promise<void>;
  verifyActiveToken: () => Promise<void>;
  addToken: (label: string, token: string) => Promise<{ success: boolean; error?: string }>;
  setTokenActive: (id: string) => Promise<{ success: boolean; error?: string }>;
  deleteToken: (id: string) => Promise<{ success: boolean; error?: string }>;
  editToken: (id: string, label?: string, token?: string) => Promise<{ success: boolean; error?: string }>;
}

const TokenContext = createContext<TokenContextType | undefined>(undefined);

export function TokenProvider({ children }: { children: React.ReactNode }) {
  const tokenState = useCfToken();

  return (
    <TokenContext.Provider value={tokenState}>
      {children}
    </TokenContext.Provider>
  );
}

export function useToken() {
  const context = useContext(TokenContext);
  if (context === undefined) {
    throw new Error('useToken must be used within a TokenProvider');
  }
  return context;
}
