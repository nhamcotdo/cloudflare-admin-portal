'use client';

import React, { useState } from 'react';
import { useToken } from '@/context/TokenContext';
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
  ArrowRight 
} from 'lucide-react';

export default function TokensPage() {
  const { 
    tokens, 
    addToken, 
    setTokenActive, 
    deleteToken, 
    isLoading 
  } = useToken();

  const [label, setLabel] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Connection testing state
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Form error state
  const [error, setError] = useState('');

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

  return (
    <div className="max-w-5xl mx-auto flex flex-col gap-8 animate-fade-in">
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
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none transition-colors"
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
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl pl-4 pr-10 py-2.5 w-full text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none transition-colors"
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

            {isLoading ? (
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
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-1">
                          Added {new Date(t.created_at).toLocaleDateString()}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!t.is_active && (
                        <button
                          onClick={() => setTokenActive(t.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <span>Use Token</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}

                      <button
                        onClick={() => deleteToken(t.id)}
                        className="p-2 text-zinc-500 hover:text-rose-500 rounded-lg hover:bg-zinc-850/50 transition-colors cursor-pointer"
                        title="Delete token"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
