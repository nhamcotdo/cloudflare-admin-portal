'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useToken } from '@/context/TokenContext';
import { 
  Globe, 
  Key, 
  RefreshCw, 
  Cloud, 
  CheckCircle, 
  AlertCircle, 
  Loader2,
  ChevronDown,
  Menu,
  X
} from 'lucide-react';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { 
    tokens, 
    activeToken, 
    verification, 
    isLoading, 
    isValidating, 
    setTokenActive, 
    verifyActiveToken 
  } = useToken();
  
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [tokenDropdownOpen, setTokenDropdownOpen] = useState(false);

  const isActiveLink = (path: string) => {
    if (path === '/') {
      return pathname === '/' || pathname.startsWith('/zones');
    }
    return pathname === path;
  };

  const linkClass = (path: string) => {
    const active = isActiveLink(path);
    return `flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all duration-200 ${
      active 
        ? 'bg-orange-500/10 text-orange-500 border border-orange-500/20' 
        : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50'
    }`;
  };

  const handleTokenChange = async (id: string) => {
    await setTokenActive(id);
    setTokenDropdownOpen(false);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col md:flex-row">
      {/* Mobile Top Bar */}
      <header className="md:hidden flex items-center justify-between px-6 py-4 bg-zinc-900 border-b border-zinc-800">
        <Link href="/" className="flex items-center gap-2 font-bold text-lg text-zinc-100">
          <Cloud className="w-6 h-6 text-orange-500 fill-orange-500/20" />
          <span>CF Admin</span>
        </Link>
        <button 
          onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
          className="text-zinc-400 hover:text-zinc-100 p-1"
        >
          {mobileSidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </header>

      {/* Sidebar Navigation */}
      <aside className={`
        fixed inset-y-0 left-0 z-50 w-64 bg-zinc-900 border-r border-zinc-800/80 p-6 flex flex-col justify-between transition-transform duration-300 md:relative md:translate-x-0
        ${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        <div className="flex flex-col gap-8">
          {/* Logo */}
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-3 font-bold text-xl text-zinc-100 tracking-tight">
              <div className="bg-orange-500/10 p-2 rounded-lg border border-orange-500/20">
                <Cloud className="w-6 h-6 text-orange-500 fill-orange-500/20" />
              </div>
              <div className="flex flex-col">
                <span>Cloudflare</span>
                <span className="text-xs text-orange-500 font-semibold tracking-wider uppercase">Portal</span>
              </div>
            </Link>
            <button 
              onClick={() => setMobileSidebarOpen(false)}
              className="md:hidden text-zinc-400 hover:text-zinc-100 p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-2">
            <Link 
              href="/" 
              className={linkClass('/')}
              onClick={() => setMobileSidebarOpen(false)}
            >
              <Globe className="w-4 h-4" />
              <span>Domains & Zones</span>
            </Link>
            <Link 
              href="/tokens" 
              className={linkClass('/tokens')}
              onClick={() => setMobileSidebarOpen(false)}
            >
              <Key className="w-4 h-4" />
              <span>API Tokens</span>
            </Link>
          </nav>
        </div>

        {/* Active Token Info Panel at bottom */}
        <div className="mt-auto pt-6 border-t border-zinc-800">
          {isLoading ? (
            <div className="flex items-center gap-3 text-zinc-500 text-xs px-2 py-3">
              <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
              <span>Loading configuration...</span>
            </div>
          ) : activeToken ? (
            <div className="bg-zinc-950/50 p-4 rounded-xl border border-zinc-800/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold">Active Token</span>
                <button 
                  onClick={verifyActiveToken} 
                  disabled={isValidating}
                  className="text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-50"
                  title="Refresh connectivity"
                >
                  <RefreshCw className={`w-3 h-3 ${isValidating ? 'animate-spin' : ''}`} />
                </button>
              </div>
              
              <div className="font-semibold text-sm text-zinc-200 truncate mb-2">
                {activeToken.label}
              </div>

              <div className="flex items-center gap-2">
                {isValidating ? (
                  <>
                    <div className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse" />
                    <span className="text-xs text-zinc-500">Checking...</span>
                  </>
                ) : verification?.valid ? (
                  <>
                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                    <span className="text-xs text-emerald-500 font-medium">Connected</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-rose-500" />
                    <span className="text-xs text-rose-500 font-medium" title={verification?.error}>
                      Connection Error
                    </span>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-zinc-950/50 p-4 rounded-xl border border-zinc-800/50 text-center">
              <AlertCircle className="w-5 h-5 text-zinc-600 mx-auto mb-2" />
              <p className="text-xs text-zinc-500 mb-3">No active API Token configured.</p>
              <Link 
                href="/tokens"
                className="inline-block text-xs bg-orange-500 hover:bg-orange-600 text-white font-medium px-4 py-2 rounded-lg transition-colors"
                onClick={() => setMobileSidebarOpen(false)}
              >
                Add Token
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="hidden md:flex items-center justify-between px-8 py-5 bg-zinc-900/40 border-b border-zinc-800/80 backdrop-blur-md">
          <div>
            <h1 className="text-lg font-bold text-zinc-100 tracking-tight">
              {pathname === '/' && 'Zones Dashboard'}
              {pathname.startsWith('/zones/') && 'Manage Zone'}
              {pathname === '/tokens' && 'API Token Configuration'}
            </h1>
            <p className="text-xs text-zinc-500">
              Cloudflare Administration Panel
            </p>
          </div>

          {/* Token Switcher in Top Bar */}
          {!isLoading && tokens.length > 0 && (
            <div className="relative">
              <button
                onClick={() => setTokenDropdownOpen(!tokenDropdownOpen)}
                className="flex items-center gap-3 px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-sm hover:bg-zinc-800/80 transition-colors"
              >
                <Key className="w-4 h-4 text-orange-500" />
                <span className="font-medium text-zinc-200 max-w-[120px] truncate">
                  {activeToken ? activeToken.label : 'Select Token'}
                </span>
                <ChevronDown className="w-4 h-4 text-zinc-500" />
              </button>

              {tokenDropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-30" 
                    onClick={() => setTokenDropdownOpen(false)} 
                  />
                  <div className="absolute right-0 mt-2 w-56 bg-zinc-900 border border-zinc-850 rounded-xl shadow-2xl z-40 p-2 overflow-hidden">
                    <div className="px-3 py-2 text-xs font-bold text-zinc-500 uppercase tracking-wider">
                      Switch Cloudflare Token
                    </div>
                    <div className="flex flex-col gap-1 max-h-60 overflow-y-auto">
                      {tokens.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => handleTokenChange(t.id)}
                          className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between ${
                            t.is_active 
                              ? 'bg-orange-500/10 text-orange-500 font-semibold' 
                              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
                          }`}
                        >
                          <span className="truncate">{t.label}</span>
                          {t.is_active && <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </header>

        {/* Children Page Content */}
        <main className="flex-1 p-6 md:p-8 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
