'use client';

import { useState, useEffect, useCallback } from 'react';

export interface TokenInfo {
  id: string;
  label: string;
  is_active: boolean;
  created_at: string;
  is_shared?: boolean;
  owner_username?: string | null;
}

export interface VerificationInfo {
  valid: boolean;
  status?: string;
  id?: string;
  expires_on?: string;
  error?: string;
}

export function useCfToken() {
  const [tokens, setTokens] = useState<TokenInfo[]>([]);
  const [activeToken, setActiveToken] = useState<TokenInfo | null>(null);
  const [verification, setVerification] = useState<VerificationInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isValidating, setIsValidating] = useState(false);

  // Verify the currently active token
  const verifyActiveToken = useCallback(async () => {
    try {
      setIsValidating(true);
      const res = await fetch('/api/cf/verify');
      const data: VerificationInfo = await res.json();
      setVerification(data);
    } catch (err: any) {
      setVerification({
        valid: false,
        error: err.message || 'Connection failed',
      });
    } finally {
      setIsValidating(false);
    }
  }, []);

  // Fetch all tokens from database
  const fetchTokens = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/tokens');
      if (!res.ok) throw new Error('Failed to fetch tokens');
      
      const data: TokenInfo[] = await res.json();
      setTokens(data);
      
      const active = data.find((t) => t.is_active) || null;
      setActiveToken(active);
      
      // If there is an active token, verify it
      if (active) {
        verifyActiveToken();
      } else {
        setVerification(null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, [verifyActiveToken]);


  // Add a new token
  const addToken = async (label: string, token: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, token }),
      });
      
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Failed to add token' };
      }
      
      await fetchTokens();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to connect' };
    }
  };

  // Set a token as active
  const setTokenActive = async (id: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/tokens', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Failed to activate token' };
      }
      
      await fetchTokens();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update active token' };
    }
  };

  // Delete a token
  const deleteToken = async (id: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch(`/api/tokens?id=${id}`, {
        method: 'DELETE',
      });
      
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Failed to delete token' };
      }
      
      await fetchTokens();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to delete token' };
    }
  };

  // Edit a token
  const editToken = async (id: string, label?: string, token?: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/tokens', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, label, token }),
      });
      
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Failed to update token' };
      }
      
      await fetchTokens();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update token' };
    }
  };

  useEffect(() => {
    fetchTokens();
  }, [fetchTokens]);

  return {
    tokens,
    activeToken,
    verification,
    isLoading,
    isValidating,
    refreshTokens: fetchTokens,
    verifyActiveToken,
    addToken,
    setTokenActive,
    deleteToken,
    editToken,
  };
}
