'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useToken } from '@/context/TokenContext';
import { 
  Globe, 
  Search, 
  RefreshCw, 
  Loader2, 
  AlertCircle, 
  Server,
  Calendar,
  Lock,
  ArrowRight,
  ShieldAlert,
  Key,
  Users
} from 'lucide-react';

interface Zone {
  id: string;
  name: string;
  status: string;
  paused: boolean;
  type: string;
  development_mode: number;
  name_servers: string[];
  original_name_servers: string[];
  original_registrar: string;
  created_on: string;
  tokenId?: string;
  tokenLabel?: string;
  isShared?: boolean;
  ownerUsername?: string;
}

export default function DashboardPage() {
  const { tokens, activeToken, verification, isLoading: tokensLoading } = useToken();
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Filtering & search
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all, active, pending

  const fetchZones = useCallback(async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const url = force ? '/api/cf/zones?refresh=true' : '/api/cf/zones';
      const res = await fetch(url);
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch zones');
      }
      
      setZones(data);
    } catch (err: any) {
      setError(err.message || 'An error occurred while loading zones.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!tokensLoading) {
      fetchZones(false);
    }
  }, [tokensLoading, tokens.length, fetchZones]);

  // Filter logic
  const filteredZones = zones.filter((zone) => {
    const matchesSearch = zone.name.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = 
      statusFilter === 'all' || 
      (statusFilter === 'active' && zone.status === 'active') ||
      (statusFilter === 'pending' && zone.status !== 'active');
    return matchesSearch && matchesStatus;
  });

  // Render loading state if tokens are loading
  if (tokensLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-zinc-500 animate-fade-in">
        <Loader2 className="w-10 h-10 animate-spin text-orange-500" />
        <span className="text-sm">Loading dashboard...</span>
      </div>
    );
  }

  // Render when no tokens are configured at all AND no zones are found (neither owned nor shared)
  if (tokens.length === 0 && zones.length === 0 && !loading) {
    return (
      <div className="max-w-xl mx-auto py-16 flex flex-col items-center justify-center text-center gap-6 animate-fade-in">
        <div className="bg-orange-500/10 p-5 rounded-full border border-orange-500/20 text-orange-500">
          <Key className="w-10 h-10" />
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-2xl font-bold text-zinc-100 tracking-tight">No API Tokens Configured</h2>
          <p className="text-sm text-zinc-400 max-w-md leading-relaxed">
            To view and manage Cloudflare domains, please configure at least one API Token. Stored tokens are fully encrypted.
          </p>
        </div>
        <Link 
          href="/tokens" 
          className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold px-6 py-3 rounded-xl transition-all duration-200 shadow-lg shadow-orange-500/15 cursor-pointer"
        >
          <span>Configure API Token</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-8 animate-fade-in">
      {/* Active Token Verification Alert */}
      {verification && !verification.valid && (
        <div className="flex items-start gap-3 bg-rose-500/10 border border-rose-500/20 text-rose-500 p-4 rounded-xl text-xs">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold">Active Token Connection Issue</span>
            <span>
              The token marked as active has configuration issues: {verification.error || 'Check scopes'}. 
              Go to <Link href="/tokens" className="underline font-bold hover:text-rose-400">Token Manager</Link> to update or change active token.
            </span>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-zinc-100 tracking-tight flex items-center gap-3">
            <Globe className="w-6 h-6 text-orange-500" />
            <span>Domains & Zones</span>
          </h2>
          <p className="text-sm text-zinc-400">
            Select a domain to configure caching, DNS records, and WAF rules. Showing domains across all stored tokens.
          </p>
        </div>
        <button
          onClick={() => fetchZones(true)}
          disabled={loading}
          className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Zones</span>
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 bg-zinc-900/40 p-4 border border-zinc-800/80 rounded-2xl">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 w-4 h-4" />
          <input
            type="text"
            placeholder="Search domains..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-zinc-950 border border-zinc-850 pl-10 pr-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-orange-500 transition-colors"
          />
        </div>
        
        <div className="flex gap-2">
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-zinc-800 text-zinc-100 border-zinc-750'
                : 'bg-zinc-950 text-zinc-400 border-zinc-850 hover:text-zinc-200'
            }`}
          >
            All Domains ({zones.length})
          </button>
          <button
            onClick={() => setStatusFilter('active')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              statusFilter === 'active'
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                : 'bg-zinc-950 text-zinc-400 border-zinc-850 hover:text-zinc-200'
            }`}
          >
            Active
          </button>
          <button
            onClick={() => setStatusFilter('pending')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              statusFilter === 'pending'
                ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20'
                : 'bg-zinc-950 text-zinc-400 border-zinc-850 hover:text-zinc-200'
            }`}
          >
            Pending / Paused
          </button>
        </div>
      </div>

      {/* Zones Listing */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-zinc-500">
          <Loader2 className="w-10 h-10 animate-spin text-orange-500" />
          <span className="text-sm">Fetching zones from Cloudflare...</span>
        </div>
      ) : error ? (
        <div className="flex items-center gap-3 bg-rose-500/10 border border-rose-500/20 text-rose-500 p-6 rounded-2xl">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <div className="flex flex-col gap-1">
            <span className="font-semibold text-sm">Failed to retrieve domains</span>
            <span className="text-xs text-rose-400">{error}</span>
          </div>
        </div>
      ) : filteredZones.length === 0 ? (
        <div className="py-24 border border-dashed border-zinc-800 rounded-3xl text-center flex flex-col items-center justify-center gap-3">
          <Globe className="w-12 h-12 text-zinc-700" />
          <div className="flex flex-col gap-1">
            <h4 className="font-semibold text-zinc-300">No domains found</h4>
            <p className="text-xs text-zinc-500 max-w-sm leading-relaxed">
              No zones matched your filters. Make sure your configured API tokens have Zone Read permissions.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          {filteredZones.map((zone) => (
            <div 
              key={zone.id}
              className="bg-zinc-900/60 border border-zinc-850 hover:border-zinc-750/80 rounded-2xl p-5 transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-5 group relative overflow-hidden"
            >
              <div className="absolute right-0 top-0 translate-x-1/3 -translate-y-1/3 w-32 h-32 bg-orange-500/5 rounded-full blur-2xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
              
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <div className="bg-orange-500/10 p-3 rounded-xl border border-orange-500/20 text-orange-500 shrink-0">
                  <Globe className="w-5.5 h-5.5" />
                </div>
                
                <div className="min-w-0 flex-1 grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Name and Status */}
                  <div className="flex flex-col gap-1 min-w-0 justify-center">
                    <span className="font-bold text-zinc-100 truncate text-base group-hover:text-orange-500 transition-colors">
                      {zone.name}
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[9px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full border ${
                        zone.status === 'active'
                          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                          : 'bg-yellow-500/10 border-yellow-500/20 text-yellow-400'
                      }`}>
                        {zone.status}
                      </span>
                      <span className="text-[11px] text-zinc-500 font-medium">
                        {zone.type === 'full' ? 'Full DNS Setup' : 'CNAME Setup'}
                      </span>
                      {zone.isShared && (
                        <span className="text-[9px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full border bg-blue-500/10 border-blue-500/20 text-blue-400 flex items-center gap-1">
                          <Users className="w-2.5 h-2.5 text-blue-400" />
                          <span>Shared by {zone.ownerUsername}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Token Info */}
                  <div className="flex flex-col justify-center text-xs text-zinc-400 gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5 text-zinc-500" />
                      <span className="truncate">
                        Token: <span className="font-semibold text-zinc-300">{zone.tokenLabel || 'Default'}</span>
                      </span>
                    </div>
                    <div className="text-[10px] text-zinc-500 font-medium">
                      Added {new Date(zone.created_on).toLocaleDateString()}
                    </div>
                  </div>

                  {/* Name Servers */}
                  <div className="hidden md:flex flex-col justify-center text-xs text-zinc-400 gap-1 min-w-0">
                    <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">Cloudflare NS</span>
                    <span className="font-mono text-[10px] text-zinc-400 truncate">
                      {zone.name_servers?.slice(0, 2).join(', ') || 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Button */}
              <div className="shrink-0 flex items-center justify-end">
                <Link 
                  href={`/zones/${zone.id}`}
                  className="flex items-center gap-2 bg-zinc-950 border border-zinc-800 hover:border-orange-500/50 hover:bg-orange-500/10 hover:text-orange-500 text-zinc-350 font-semibold px-4.5 py-2.5 rounded-xl text-xs transition-all duration-200 cursor-pointer w-full sm:w-auto text-center justify-center"
                >
                  <span>Manage Domain</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
