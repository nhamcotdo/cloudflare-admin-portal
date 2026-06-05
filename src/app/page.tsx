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
  Key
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
}

export default function DashboardPage() {
  const { activeToken, verification } = useToken();
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Filtering & search
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all, active, pending

  const fetchZones = useCallback(async () => {
    if (!activeToken) return;
    
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/cf/zones');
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
  }, [activeToken]);

  useEffect(() => {
    if (activeToken) {
      fetchZones();
    } else {
      setZones([]);
    }
  }, [activeToken, fetchZones]);

  // Filter logic
  const filteredZones = zones.filter((zone) => {
    const matchesSearch = zone.name.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = 
      statusFilter === 'all' || 
      (statusFilter === 'active' && zone.status === 'active') ||
      (statusFilter === 'pending' && zone.status !== 'active');
    return matchesSearch && matchesStatus;
  });

  // Render when no token is added
  if (!activeToken) {
    return (
      <div className="max-w-xl mx-auto py-16 flex flex-col items-center justify-center text-center gap-6 animate-fade-in">
        <div className="bg-orange-500/10 p-5 rounded-full border border-orange-500/20 text-orange-500">
          <Key className="w-10 h-10" />
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-2xl font-bold text-zinc-100 tracking-tight">No API Token Configured</h2>
          <p className="text-sm text-zinc-400 max-w-md leading-relaxed">
            To view and manage your Cloudflare domains, please add an API Token. Stored tokens are fully encrypted.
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

  // Render when token is invalid/verification fails
  if (verification && !verification.valid) {
    return (
      <div className="max-w-xl mx-auto py-16 flex flex-col items-center justify-center text-center gap-6 animate-fade-in">
        <div className="bg-rose-500/10 p-5 rounded-full border border-rose-500/20 text-rose-500">
          <ShieldAlert className="w-10 h-10" />
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="text-2xl font-bold text-zinc-100 tracking-tight">Token Verification Failed</h2>
          <p className="text-sm text-zinc-400 max-w-md leading-relaxed">
            The active Cloudflare token responded with an error. Please verify that the token is correct and has the required permissions.
          </p>
          {verification.error && (
            <div className="bg-zinc-900 border border-zinc-800 text-rose-400 text-xs px-4 py-3 rounded-xl max-w-sm mx-auto font-mono mt-2 break-all text-left">
              {verification.error}
            </div>
          )}
        </div>
        <div className="flex gap-3">
          <button 
            onClick={fetchZones}
            className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 font-semibold px-5 py-2.5 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry Connection</span>
          </button>
          <Link 
            href="/tokens" 
            className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold px-5 py-2.5 rounded-xl transition-colors cursor-pointer"
          >
            <span>Update Token</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-8 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-zinc-100 tracking-tight flex items-center gap-3">
            <Globe className="w-6 h-6 text-orange-500" />
            <span>Domains & Zones</span>
          </h2>
          <p className="text-sm text-zinc-400">
            Select a domain to configure caching, DNS records, and security custom rules.
          </p>
        </div>
        <button
          onClick={fetchZones}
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
              No zones matched your current filters. Make sure the API token has Zone Read permissions.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredZones.map((zone) => (
            <div 
              key={zone.id}
              className="bg-zinc-900 border border-zinc-850 hover:border-zinc-700 rounded-2xl p-6 transition-all duration-200 flex flex-col justify-between gap-6 group relative overflow-hidden"
            >
              <div className="absolute right-0 top-0 translate-x-1/3 -translate-y-1/3 w-32 h-32 bg-orange-500/5 rounded-full blur-2xl opacity-0 group-hover:opacity-100 transition-opacity" />
              
              <div className="flex flex-col gap-4">
                {/* Name & Status */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="bg-orange-500/10 p-2.5 rounded-xl border border-orange-500/20 text-orange-500">
                      <Globe className="w-5 h-5" />
                    </div>
                    <span className="font-bold text-zinc-200 truncate text-base group-hover:text-orange-500 transition-colors">
                      {zone.name}
                    </span>
                  </div>
                  
                  <span className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full border ${
                    zone.status === 'active'
                      ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                      : 'bg-yellow-500/10 border-yellow-500/20 text-yellow-400'
                  }`}>
                    {zone.status}
                  </span>
                </div>

                <hr className="border-zinc-850" />

                {/* Info details */}
                <div className="flex flex-col gap-2 text-xs text-zinc-400">
                  <div className="flex items-center gap-2">
                    <Server className="w-3.5 h-3.5 text-zinc-500" />
                    <span className="truncate">Type: {zone.type === 'full' ? 'Full DNS Setup' : 'CNAME Setup'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                    <span>Added {new Date(zone.created_on).toLocaleDateString()}</span>
                  </div>
                  <div className="flex items-start gap-2 mt-1">
                    <Lock className="w-3.5 h-3.5 text-zinc-500 mt-0.5" />
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">Cloudflare NS</span>
                      <span className="font-mono text-[10px] text-zinc-400 break-all leading-tight">
                        {zone.name_servers?.slice(0, 2).join(', ') || 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action */}
              <Link 
                href={`/zones/${zone.id}`}
                className="w-full flex items-center justify-center gap-2 bg-zinc-950 border border-zinc-800 hover:border-orange-500/50 hover:bg-orange-500/10 hover:text-orange-500 text-zinc-300 font-semibold px-4 py-2.5 rounded-xl text-xs transition-all duration-200 cursor-pointer"
              >
                <span>Manage Domain</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
