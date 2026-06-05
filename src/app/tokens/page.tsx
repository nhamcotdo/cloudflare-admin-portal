'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useToken } from '@/context/TokenContext';
import { useAuth } from '@/context/AuthContext';
import { 
  Key, 
  Plus, 
  Trash2, 
  CheckCircle, 
  AlertCircle, 
  Eye, 
  EyeOff, 
  Loader2, 
  ShieldCheck, 
  ArrowRight,
  Share2,
  Lock,
  User as UserIcon,
  Globe,
  Settings
} from 'lucide-react';

interface Zone {
  id: string;
  name: string;
  isShared: boolean;
}

export default function TokensPage() {
  const { 
    tokens, 
    addToken, 
    setTokenActive, 
    deleteToken, 
    isLoading: tokensLoading 
  } = useToken();

  const { changePassword } = useAuth();

  const [activeSubTab, setActiveSubTab] = useState<'tokens' | 'sharing' | 'security'>('tokens');

  // Token Form States
  const [label, setLabel] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [error, setError] = useState('');

  // Password Form States
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  // Sharing States
  const [otherUsers, setOtherUsers] = useState<any[]>([]);
  const [shares, setShares] = useState<{ sharedByMe: any[]; sharedWithMe: any[] }>({ sharedByMe: [], sharedWithMe: [] });
  const [sharesLoading, setSharesLoading] = useState(false);
  
  // Create Share Form States
  const [toUsername, setToUsername] = useState('');
  const [shareType, setShareType] = useState<'domain' | 'token' | 'all'>('domain');
  const [targetId, setTargetId] = useState('');
  const [myZones, setMyZones] = useState<Zone[]>([]);
  const [shareError, setShareError] = useState('');
  const [shareSuccess, setShareSuccess] = useState('');
  const [sharingActionLoading, setSharingActionLoading] = useState(false);

  // Load other users for sharing
  const fetchOtherUsers = useCallback(async () => {
    try {
      const res = await fetch('/api/users');
      if (res.ok) {
        setOtherUsers(await res.json());
      }
    } catch (err) {
      console.error('Failed to load other users', err);
    }
  }, []);

  // Load my domains for selection (filter out already shared ones)
  const fetchMyZones = useCallback(async () => {
    try {
      const res = await fetch('/api/cf/zones');
      if (res.ok) {
        const data = await res.json();
        const owned = data.filter((z: any) => !z.isShared);
        setMyZones(owned);
        if (owned.length > 0) {
          setTargetId(owned[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to load owned zones', err);
    }
  }, []);

  // Load existing shares
  const fetchShares = useCallback(async () => {
    setSharesLoading(true);
    try {
      const res = await fetch('/api/shares');
      if (res.ok) {
        setShares(await res.json());
      }
    } catch (err) {
      console.error('Failed to load shares', err);
    } finally {
      setSharesLoading(false);
    }
  }, []);

  // Load dependency states when entering sharing tab
  useEffect(() => {
    if (activeSubTab === 'sharing') {
      fetchOtherUsers();
      fetchMyZones();
      fetchShares();
      setShareError('');
      setShareSuccess('');
    }
  }, [activeSubTab, fetchOtherUsers, fetchMyZones, fetchShares]);

  // Handle default target selection changes
  useEffect(() => {
    if (shareType === 'domain' && myZones.length > 0) {
      setTargetId(myZones[0].id);
    } else if (shareType === 'token') {
      // Find my owned tokens
      const myOwnedTokens = tokens.filter((t: any) => !t.is_shared);
      if (myOwnedTokens.length > 0) {
        setTargetId(myOwnedTokens[0].id);
      } else {
        setTargetId('');
      }
    } else {
      setTargetId('');
    }
  }, [shareType, myZones, tokens]);

  const handleTestConnection = async () => {
    if (!token) {
      setError('Please input a token value first');
      return;
    }
    
    setError('');
    setIsTesting(true);
    setTestResult(null);

    try {
      const res = await fetch('/api/cf/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      
      const data = await res.json();
      if (data.valid) {
        setTestResult({
          success: true,
          message: `Success! Token is valid (status: ${data.status})`,
        });
      } else {
        setTestResult({
          success: false,
          message: data.error || 'Invalid API Token.',
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Connection failed',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleAddToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label || !token) {
      setError('Both label and token fields are required');
      return;
    }

    setError('');
    setIsSubmitting(true);
    setTestResult(null);

    const result = await addToken(label, token);
    setIsSubmitting(false);

    if (result.success) {
      setLabel('');
      setToken('');
      setError('');
    } else {
      setError(result.error || 'Failed to add token');
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!oldPassword || !newPassword || !confirmPassword) {
      setPasswordError('Please fill in all password fields.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setPasswordLoading(true);
    const result = await changePassword(oldPassword, newPassword);
    setPasswordLoading(false);

    if (result.success) {
      setPasswordSuccess('Password updated successfully!');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } else {
      setPasswordError(result.error || 'Failed to update password');
    }
  };

  const handleCreateShareSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setShareError('');
    setShareSuccess('');

    if (!toUsername) {
      setShareError('Please select a user to share with.');
      return;
    }

    if (shareType !== 'all' && !targetId) {
      setShareError('Please select a target resource to share.');
      return;
    }

    setSharingActionLoading(true);
    try {
      const res = await fetch('/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toUsername,
          shareType,
          targetId: shareType === 'all' ? undefined : targetId,
        }),
      });
      const data = await res.json();
      
      if (!res.ok) {
        setShareError(data.error || 'Failed to share resource');
      } else {
        setShareSuccess('Resource shared successfully!');
        fetchShares();
      }
    } catch (err: any) {
      setShareError(err.message || 'An error occurred.');
    } finally {
      setSharingActionLoading(false);
    }
  };

  const handleRevokeShare = async (id: string) => {
    if (!confirm('Are you sure you want to revoke this share? The user will immediately lose access.')) return;
    try {
      const res = await fetch(`/api/shares?id=${id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        fetchShares();
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to revoke share');
      }
    } catch (err) {
      console.error('Error revoking share', err);
    }
  };

  return (
    <div className="max-w-5xl mx-auto flex flex-col gap-6 animate-fade-in pb-12">
      {/* Tab bar for sub configurations */}
      <div className="flex border-b border-zinc-800 gap-1 pb-px overflow-x-auto">
        <button
          onClick={() => setActiveSubTab('tokens')}
          className={`flex items-center gap-2 px-5 py-3 border-b-2 font-medium text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSubTab === 'tokens'
              ? 'border-orange-500 text-orange-500'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Key className="w-4 h-4" />
          <span>API Tokens</span>
        </button>

        <button
          onClick={() => setActiveSubTab('sharing')}
          className={`flex items-center gap-2 px-5 py-3 border-b-2 font-medium text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSubTab === 'sharing'
              ? 'border-orange-500 text-orange-500'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Share2 className="w-4 h-4" />
          <span>Resource Sharing</span>
        </button>

        <button
          onClick={() => setActiveSubTab('security')}
          className={`flex items-center gap-2 px-5 py-3 border-b-2 font-medium text-sm transition-all whitespace-nowrap cursor-pointer ${
            activeSubTab === 'security'
              ? 'border-orange-500 text-orange-500'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>Security Settings</span>
        </button>
      </div>

      {/* SUB-TABS CONTENT */}
      {activeSubTab === 'tokens' && (
        <div className="flex flex-col gap-8">
          {/* Intro section */}
          <div className="bg-zinc-900 border border-zinc-800/80 rounded-2xl p-6 md:p-8 relative overflow-hidden">
            <div className="absolute right-0 top-0 translate-x-1/4 -translate-y-1/4 w-64 h-64 bg-orange-500/5 rounded-full blur-3xl" />
            <div className="flex flex-col md:flex-row md:items-center gap-6 z-10 relative">
              <div className="bg-orange-500/10 p-4 rounded-xl border border-orange-500/20 self-start md:self-center">
                <ShieldCheck className="w-8 h-8 text-orange-500" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-zinc-100 mb-1">Secure Token Management</h2>
                <p className="text-sm text-zinc-400 max-w-xl leading-relaxed">
                  Cloudflare API Tokens grant portal access to zones. We store them encrypted with 
                  <strong> AES-256-GCM</strong> locally on your database. They are never transmitted to any third party.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left column: Add Token Form */}
            <div className="lg:col-span-1 flex flex-col gap-6">
              <div className="bg-zinc-900/60 border border-zinc-800/60 rounded-2xl p-6 flex flex-col gap-5">
                <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-orange-500" />
                  <span>Add API Token</span>
                </h3>

                <form onSubmit={handleAddToken} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-zinc-400">Token Label</label>
                    <input
                      type="text"
                      placeholder="e.g. Production Zones"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-650 focus:outline-none transition-colors"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-zinc-400">Cloudflare Token</label>
                    <div className="relative">
                      <input
                        type={showToken ? 'text' : 'password'}
                        placeholder="Enter token string"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl pl-4 pr-10 py-2.5 w-full text-sm text-zinc-100 placeholder-zinc-650 focus:outline-none transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowToken(!showToken)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                      >
                        {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs p-3 rounded-lg">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                  )}

                  {testResult && (
                    <div className={`flex items-start gap-2 text-xs p-3 rounded-lg border ${
                      testResult.success 
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' 
                        : 'bg-rose-500/10 border-rose-500/20 text-rose-500'
                    }`}>
                      {testResult.success ? (
                        <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span className="break-all">{testResult.message}</span>
                    </div>
                  )}

                  <div className="flex gap-2 mt-2">
                    <button
                      type="button"
                      onClick={handleTestConnection}
                      disabled={isTesting || isSubmitting || !token}
                      className="flex-1 text-center py-2.5 rounded-xl border border-zinc-850 text-xs font-semibold hover:bg-zinc-800 text-zinc-300 disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isTesting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Test API</span>
                    </button>

                    <button
                      type="submit"
                      disabled={isSubmitting || isTesting}
                      className="flex-1 bg-orange-500 hover:bg-orange-600 text-white py-2.5 rounded-xl text-xs font-semibold disabled:opacity-50 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Save Token</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Right column: Token list */}
            <div className="lg:col-span-2 flex flex-col gap-6">
              <div className="bg-zinc-900/60 border border-zinc-800/60 rounded-2xl p-6 flex flex-col gap-5">
                <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                  <Key className="w-4 h-4 text-orange-500" />
                  <span>Configured Tokens</span>
                </h3>

                {tokensLoading ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-500">
                    <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
                    <span className="text-sm">Retrieving tokens from database...</span>
                  </div>
                ) : tokens.length === 0 ? (
                  <div className="py-12 border border-dashed border-zinc-800 rounded-xl text-center flex flex-col items-center justify-center gap-3">
                    <div className="bg-zinc-800/40 p-3 rounded-full border border-zinc-700/30 text-zinc-500">
                      <Key className="w-6 h-6" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <h4 className="text-sm font-semibold text-zinc-300">No Configured Tokens</h4>
                      <p className="text-xs text-zinc-500 max-w-xs leading-relaxed">
                        Input a Cloudflare API token on the left panel to connect and manage your domains.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {tokens.map((t) => (
                      <div 
                        key={t.id}
                        className={`flex items-center justify-between p-4 rounded-xl border transition-all duration-200 ${
                          t.is_active 
                            ? 'bg-orange-500/5 border-orange-500/20' 
                            : 'bg-zinc-950/40 border-zinc-800/80 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`p-2 rounded-lg ${
                            t.is_active ? 'bg-orange-500/10 text-orange-500' : 'bg-zinc-800 text-zinc-400'
                          }`}>
                            <Key className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm text-zinc-200 truncate">{t.label}</span>
                              {t.is_active && (
                                <span className="bg-orange-500/10 border border-orange-500/20 text-orange-500 text-[9px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full">
                                  Active
                                </span>
                              )}
                              {t.is_shared && (
                                <span className="bg-zinc-850 border border-zinc-750 text-zinc-400 text-[9px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full">
                                  Shared by {t.owner_username}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-500 mt-1">
                              Added {new Date(t.created_at).toLocaleDateString()}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {!t.is_active && !t.is_shared && (
                            <button
                              onClick={() => setTokenActive(t.id)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
                            >
                              <span>Use Token</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}

                          {!t.is_shared && (
                            <button
                              onClick={() => deleteToken(t.id)}
                              className="p-2 text-zinc-500 hover:text-rose-500 rounded-lg hover:bg-zinc-850/50 transition-colors cursor-pointer"
                              title="Delete token"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubTab === 'sharing' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Share Resource Form */}
          <div className="lg:col-span-1 flex flex-col gap-6">
            <div className="bg-zinc-900/60 border border-zinc-800/60 rounded-2xl p-6 flex flex-col gap-5">
              <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                <Share2 className="w-4 h-4 text-orange-500" />
                <span>Share Resources</span>
              </h3>

              <form onSubmit={handleCreateShareSubmit} className="flex flex-col gap-4">
                {/* Select User to share with */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Recipient Username</label>
                  <select
                    value={toUsername}
                    onChange={(e) => setToUsername(e.target.value)}
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value="">Select recipient...</option>
                    {otherUsers.map((u) => (
                      <option key={u.id} value={u.username}>{u.username}</option>
                    ))}
                  </select>
                </div>

                {/* Share Type */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Share Type</label>
                  <select
                    value={shareType}
                    onChange={(e) => setShareType(e.target.value as any)}
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value="domain">Specific Domain/Zone</option>
                    <option value="token">Specific API Token</option>
                    <option value="all">All Resources (Everything)</option>
                  </select>
                </div>

                {/* Target Resource (if not 'all') */}
                {shareType !== 'all' && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-zinc-400">
                      Target {shareType === 'domain' ? 'Domain' : 'Token'}
                    </label>
                    
                    {shareType === 'domain' ? (
                      <select
                        value={targetId}
                        onChange={(e) => setTargetId(e.target.value)}
                        className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none"
                      >
                        {myZones.length === 0 ? (
                          <option value="">No domains available to share</option>
                        ) : (
                          myZones.map((z) => (
                            <option key={z.id} value={z.id}>{z.name}</option>
                          ))
                        )}
                      </select>
                    ) : (
                      <select
                        value={targetId}
                        onChange={(e) => setTargetId(e.target.value)}
                        className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none"
                      >
                        {tokens.filter((t: any) => !t.is_shared).length === 0 ? (
                          <option value="">No tokens available to share</option>
                        ) : (
                          tokens
                            .filter((t: any) => !t.is_shared)
                            .map((t) => (
                              <option key={t.id} value={t.id}>{t.label}</option>
                            ))
                        )}
                      </select>
                    )}
                  </div>
                )}

                {shareError && (
                  <div className="flex items-start gap-2 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs p-3 rounded-lg">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{shareError}</span>
                  </div>
                )}

                {shareSuccess && (
                  <div className="flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-xs p-3 rounded-lg">
                    <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{shareSuccess}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sharingActionLoading || otherUsers.length === 0}
                  className="bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer mt-2"
                >
                  {sharingActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Share Resource</span>
                </button>
              </form>
            </div>
          </div>

          {/* Active Shares Lists */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            {sharesLoading ? (
              <div className="bg-zinc-900/40 border border-zinc-850 py-24 flex flex-col items-center justify-center gap-3 text-zinc-500 rounded-2xl">
                <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
                <span className="text-xs">Loading shared permissions...</span>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                {/* Shared By Me Panel */}
                <div className="bg-zinc-900/60 border border-zinc-800/60 rounded-2xl p-6 flex flex-col gap-4">
                  <h3 className="text-sm font-bold text-zinc-200">Shared with Other Users</h3>
                  
                  {shares.sharedByMe.length === 0 ? (
                    <div className="py-8 border border-dashed border-zinc-800 rounded-xl text-center text-xs text-zinc-500">
                      You are not sharing any domains or tokens currently.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-zinc-850 rounded-xl bg-zinc-950/20">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-zinc-950 border-b border-zinc-850 text-zinc-400 font-bold">
                            <th className="p-3">User</th>
                            <th className="p-3">Share Type</th>
                            <th className="p-3">Target</th>
                            <th className="p-3 w-20 text-right">Revoke</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-850">
                          {shares.sharedByMe.map((s) => (
                            <tr key={s.id} className="hover:bg-zinc-800/10">
                              <td className="p-3 font-semibold text-zinc-200">{s.shared_with}</td>
                              <td className="p-3">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border capitalize ${
                                  s.share_type === 'domain' 
                                    ? 'bg-blue-500/10 border-blue-500/20 text-blue-400'
                                    : s.share_type === 'token'
                                    ? 'bg-amber-500/10 border-amber-500/20 text-amber-500'
                                    : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-450'
                                }`}>
                                  {s.share_type}
                                </span>
                              </td>
                              <td className="p-3 font-mono text-zinc-400">{s.target_name || 'All'}</td>
                              <td className="p-3 text-right">
                                <button
                                  onClick={() => handleRevokeShare(s.id)}
                                  className="p-1.5 text-zinc-500 hover:text-rose-500 rounded hover:bg-zinc-800 transition-colors cursor-pointer"
                                  title="Revoke share"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Shared With Me Panel */}
                <div className="bg-zinc-900/60 border border-zinc-800/60 rounded-2xl p-6 flex flex-col gap-4">
                  <h3 className="text-sm font-bold text-zinc-200">Shared with Me</h3>

                  {shares.sharedWithMe.length === 0 ? (
                    <div className="py-8 border border-dashed border-zinc-800 rounded-xl text-center text-xs text-zinc-500">
                      No domains or tokens have been shared with you yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-zinc-850 rounded-xl bg-zinc-950/20">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-zinc-950 border-b border-zinc-850 text-zinc-400 font-bold">
                            <th className="p-3">Owner</th>
                            <th className="p-3">Share Type</th>
                            <th className="p-3">Target</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-850">
                          {shares.sharedWithMe.map((s) => (
                            <tr key={s.id} className="hover:bg-zinc-800/10">
                              <td className="p-3 font-semibold text-zinc-200">{s.shared_by}</td>
                              <td className="p-3">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border capitalize ${
                                  s.share_type === 'domain' 
                                    ? 'bg-blue-500/10 border-blue-500/20 text-blue-400'
                                    : s.share_type === 'token'
                                    ? 'bg-amber-500/10 border-amber-500/20 text-amber-500'
                                    : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-450'
                                }`}>
                                  {s.share_type}
                                </span>
                              </td>
                              <td className="p-3 font-mono text-zinc-400">{s.target_name || 'All'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSubTab === 'security' && (
        <div className="max-w-md mx-auto w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col gap-5 mt-4">
          <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
            <Lock className="w-4 h-4 text-orange-500" />
            <span>Change Account Password</span>
          </h3>

          <form onSubmit={handleChangePasswordSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-zinc-400">Current Password</label>
              <input
                type="password"
                placeholder="Enter current password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2.5 text-sm text-zinc-100 focus:outline-none transition-colors"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-zinc-400">New Password</label>
              <input
                type="password"
                placeholder="Enter new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2.5 text-sm text-zinc-100 focus:outline-none transition-colors"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-zinc-400">Confirm New Password</label>
              <input
                type="password"
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2.5 text-sm text-zinc-100 focus:outline-none transition-colors"
              />
            </div>

            {passwordError && (
              <div className="flex items-start gap-2 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs p-3 rounded-lg">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div className="flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-xs p-3 rounded-lg">
                <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={passwordLoading}
              className="bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer mt-2"
            >
              {passwordLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Update Password</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
