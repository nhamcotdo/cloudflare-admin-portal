'use client';

import React, { useState, useEffect, useCallback, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useToken } from '@/context/TokenContext';
import { 
  Globe, 
  Server, 
  Settings, 
  Shield, 
  ShieldAlert,
  Activity, 
  RefreshCw, 
  Trash2, 
  Plus, 
  Edit2, 
  AlertTriangle, 
  CheckCircle,
  AlertCircle,
  Loader2, 
  ArrowLeft,
  X,
  Lock,
  Unlock,
  Sliders,
  Sparkles,
  Play,
  Zap,
  Copy,
  Code,
  ArrowUp,
  ArrowDown,
  GripVertical
} from 'lucide-react';
import { validateRuleExpression } from '@/lib/ruleValidator';

interface ZoneInfo {
  id: string;
  name: string;
  status: string;
  paused: boolean;
  type: string;
  development_mode: number;
  name_servers: string[];
  original_name_servers: string[];
  permissions?: string[];
  tokenId?: string;
  tokenLabel?: string;
}

interface DnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  ttl: number;
  proxied: boolean;
}

interface CloudflareRule {
  id: string;
  expression: string;
  action: string;
  enabled: boolean;
  description?: string;
  action_parameters?: any;
}

interface RulesetData {
  id: string;
  rules: CloudflareRule[];
}

export default function ZoneDetailsPage({ params }: { params: Promise<{ zoneId: string }> }) {
  const resolvedParams = use(params);
  const zoneId = resolvedParams.zoneId;

  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'overview' | 'dns' | 'cache' | 'rules' | 'analytics' | 'ssl' | 'workers'>('overview');

  // Loading & Error states
  const [loading, setLoading] = useState(true);
  
  // Security Level (Under Attack Mode)
  const [securityLevel, setSecurityLevel] = useState<string>('medium');
  const [securityLevelLoading, setSecurityLevelLoading] = useState(false);

  // Traffic Analytics
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState('');
  const [timeRange, setTimeRange] = useState<string>('24h');
  const [supportedRanges, setSupportedRanges] = useState<{
    m1: boolean;
    h1: boolean;
    d1: boolean;
  }>({ m1: true, h1: true, d1: true });

  // Traffic Filters
  const [trafficFilters, setTrafficFilters] = useState<Array<{
    id: string;
    field: string;
    operator: string;
    value: string;
  }>>([]);
  const [addFilterModalOpen, setAddFilterModalOpen] = useState(false);
  const [draftField, setDraftField] = useState<string>('clientIP');
  const [draftOperator, setDraftOperator] = useState<string>('equals');
  const [draftValue, setDraftValue] = useState<string>('');

  // Auto-Block Anti-Bot States
  const [autoBlockSettings, setAutoBlockSettings] = useState<{
    enabled: number;
    action_mode: 'block' | 'managed_challenge' | 'js_challenge' | 'challenge';
    max_requests: number;
    max_percent: number;
    window_minutes: number;
    scan_interval_minutes: number;
  }>({
    enabled: 0,
    action_mode: 'block',
    max_requests: 200,
    max_percent: 15.0,
    window_minutes: 5,
    scan_interval_minutes: 5,
  });
  const [autoBlockLogs, setAutoBlockLogs] = useState<Array<any>>([]);
  const [autoBlockModalOpen, setAutoBlockModalOpen] = useState(false);
  const [autoBlockLoading, setAutoBlockLoading] = useState(false);
  const [autoBlockScanning, setAutoBlockScanning] = useState(false);
  const [autoBlockMsg, setAutoBlockMsg] = useState('');

  const fetchAutoBlockData = useCallback(async () => {
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/auto-block`);
      const data = await res.json();
      if (res.ok && data.settings) {
        setAutoBlockSettings(data.settings);
        setAutoBlockLogs(data.logs || []);
      }
    } catch (e) {
      console.warn('Could not fetch auto-block settings:', e);
    }
  }, [zoneId]);

  const handleSaveAutoBlockSettings = async (newSettings: Partial<typeof autoBlockSettings>) => {
    setAutoBlockLoading(true);
    setAutoBlockMsg('');
    try {
      const merged = { ...autoBlockSettings, ...newSettings };
      const res = await fetch(`/api/cf/zones/${zoneId}/auto-block`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_settings',
          ...merged,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save settings');
      setAutoBlockSettings(data.settings);
      setAutoBlockMsg('Saved Auto-Block settings successfully!');
      setTimeout(() => setAutoBlockMsg(''), 3000);
    } catch (err: any) {
      setAutoBlockMsg(`Error: ${err.message}`);
    } finally {
      setAutoBlockLoading(false);
    }
  };

  const handleScanAndBlockNow = async () => {
    setAutoBlockScanning(true);
    setAutoBlockMsg('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/auto-block`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'scan_now' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to execute scan');

      const blockedCount = data.result?.blockedCount || 0;
      if (data.logs) setAutoBlockLogs(data.logs);

      setAutoBlockMsg(
        blockedCount > 0
          ? `Scanned & blocked ${blockedCount} abnormal IP(s)!`
          : 'Scanned: No abnormal IP exceeded thresholds.'
      );
      fetchRulesets();
      fetchIpRules();
      fetchAnalytics(timeRange, trafficFilters);
      setTimeout(() => setAutoBlockMsg(''), 5000);
    } catch (err: any) {
      setAutoBlockMsg(`Scan error: ${err.message}`);
    } finally {
      setAutoBlockScanning(false);
    }
  };

  const FILTER_FIELD_OPTIONS = [
    { id: 'clientIP', label: 'Source IP / Client IP' },
    { id: 'ipVersion', label: 'IP version' },
    { id: 'host', label: 'Host' },
    { id: 'path', label: 'Query path / URL' },
    { id: 'country', label: 'Country / Location' },
    { id: 'statusCode', label: 'Status code' },
    { id: 'method', label: 'HTTP Method' },
    { id: 'protocol', label: 'Protocol' },
    { id: 'userAgent', label: 'User Agent' },
  ];

  const FILTER_OPERATOR_OPTIONS = [
    { id: 'equals', label: 'equals' },
    { id: 'does_not_equal', label: 'does not equal' },
    { id: 'in', label: 'in' },
    { id: 'starts_with', label: 'starts with' },
  ];
  const [error, setError] = useState('');
  
  // Data states
  const [zone, setZone] = useState<ZoneInfo | null>(null);
  const [dnsRecords, setDnsRecords] = useState<DnsRecord[]>([]);
  const [cacheRules, setCacheRules] = useState<CloudflareRule[]>([]);
  const [securityRules, setSecurityRules] = useState<CloudflareRule[]>([]);
  
  // Cache Settings
  const [devMode, setDevMode] = useState<'on' | 'off'>('off');
  const [devModeLoading, setDevModeLoading] = useState(false);
  const [purgeInput, setPurgeInput] = useState('');
  const [isPurging, setIsPurging] = useState(false);
  
  // Success / Info notifications
  const [successMsg, setSuccessMsg] = useState('');

  // DNS Record Modal State
  const [dnsModalOpen, setDnsModalOpen] = useState(false);
  const [editingDns, setEditingDns] = useState<DnsRecord | null>(null);
  const [dnsType, setDnsType] = useState('A');
  const [dnsName, setDnsName] = useState('');
  const [dnsContent, setDnsContent] = useState('');
  const [dnsProxied, setDnsProxied] = useState(true);
  const [dnsTtl, setDnsTtl] = useState(1); // 1 = Auto
  const [dnsActionLoading, setDnsActionLoading] = useState(false);
  const [dnsSearch, setDnsSearch] = useState('');

  // Rule Modal State
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [rulePhase, setRulePhase] = useState<'http_request_cache_settings' | 'http_request_firewall_custom'>('http_request_cache_settings');
  const [editingRule, setEditingRule] = useState<CloudflareRule | null>(null);
  const [ruleExpr, setRuleExpr] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');
  const [ruleAction, setRuleAction] = useState('block');
  const [ruleEnabled, setRuleEnabled] = useState(true);
  const [ruleCacheAction, setRuleCacheAction] = useState<boolean>(true); // true = cache, false = bypass
  const [ruleActionLoading, setRuleActionLoading] = useState(false);
  const [ruleTtlMode, setRuleTtlMode] = useState<'respect_origin' | 'override_origin'>('respect_origin');
  const [ruleTtl, setRuleTtl] = useState<number>(14400);
  const [ruleBrowserTtlMode, setRuleBrowserTtlMode] = useState<'respect_origin' | 'override_origin'>('respect_origin');
  const [ruleBrowserTtl, setRuleBrowserTtl] = useState<number>(14400);

  // Copy Rules Modal State
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [tokens, setTokens] = useState<any[]>([]);
  const [copySourceToken, setCopySourceToken] = useState('');
  const [copySourceZones, setCopySourceZones] = useState<any[]>([]);
  const [copySourceZoneId, setCopySourceZoneId] = useState('');
  const [copySourceRules, setCopySourceRules] = useState<{ cache: CloudflareRule[]; security: CloudflareRule[] }>({ cache: [], security: [] });
  const [copySourceRulesLoading, setCopySourceRulesLoading] = useState(false);
  const [copyActionLoading, setCopyActionLoading] = useState(false);
  const [selectedRulesToCopy, setSelectedRulesToCopy] = useState<string[]>([]);
  const [selectedCacheRuleIds, setSelectedCacheRuleIds] = useState<string[]>([]);
  const [selectedSecurityRuleIds, setSelectedSecurityRuleIds] = useState<string[]>([]);
  const [selectedIpAccessRuleIds, setSelectedIpAccessRuleIds] = useState<string[]>([]);

  // Clone Rule Modal State
  const [allZones, setAllZones] = useState<ZoneInfo[]>([]);
  const [cloneModalOpen, setCloneModalOpen] = useState(false);
  const [ruleToClone, setRuleToClone] = useState<CloudflareRule | null>(null);
  const [cloneRulePhase, setCloneRulePhase] = useState<'http_request_cache_settings' | 'http_request_firewall_custom'>('http_request_cache_settings');
  const [selectedZoneIdsToClone, setSelectedZoneIdsToClone] = useState<string[]>([]);
  const [cloneLoading, setCloneLoading] = useState(false);
  const [cloneStatus, setCloneStatus] = useState<{ [zoneId: string]: 'pending' | 'success' | 'error' | string }>({});
  const [cloneSearchText, setCloneSearchText] = useState('');

  // Rule Live Validation State
  const [ruleValidationError, setRuleValidationError] = useState<string | null>(null);

  // SSL/TLS & speed settings
  const [sslSetting, setSslSetting] = useState<string>('off');
  const [alwaysUseHttps, setAlwaysUseHttps] = useState<string>('off');
  const [hstsEnabled, setHstsEnabled] = useState<boolean>(false);
  const [hstsMaxAge, setHstsMaxAge] = useState<number>(0);
  const [hstsSubdomains, setHstsSubdomains] = useState<boolean>(false);
  const [hstsPreload, setHstsPreload] = useState<boolean>(false);
  const [hstsNoSniff, setHstsNoSniff] = useState<boolean>(false);
  const [sslSettingsLoading, setSslSettingsLoading] = useState(false);
  const [sslSettingsError, setSslSettingsError] = useState('');
  const [browserCacheTtl, setBrowserCacheTtl] = useState<number>(14400);
  const [browserCacheTtlLoading, setBrowserCacheTtlLoading] = useState(false);
  const [isCustomTtl, setIsCustomTtl] = useState<boolean>(false);
  const [ruleStatusCodeTtls, setRuleStatusCodeTtls] = useState<{ from: number; to?: number; value: number }[]>([]);
  const [newStatusRange, setNewStatusRange] = useState('');
  const [newStatusTtl, setNewStatusTtl] = useState('');
  const [rawRulesetsData, setRawRulesetsData] = useState<any>(null);

  // Redirect Rules State
  const [redirectRules, setRedirectRules] = useState<CloudflareRule[]>([]);
  const [redirectRulesLoading, setRedirectRulesLoading] = useState(false);
  const [redirectModalOpen, setRedirectModalOpen] = useState(false);
  const [editingRedirect, setEditingRedirect] = useState<CloudflareRule | null>(null);
  const [redirectExpr, setRedirectExpr] = useState('');
  const [redirectDesc, setRedirectDesc] = useState('');
  const [redirectTargetUrl, setRedirectTargetUrl] = useState('');
  const [redirectStatusCode, setRedirectStatusCode] = useState<number>(301);
  const [redirectPreserveQuery, setRedirectPreserveQuery] = useState(true);
  const [redirectActionLoading, setRedirectActionLoading] = useState(false);
  const [selectedRedirectRuleIds, setSelectedRedirectRuleIds] = useState<string[]>([]);
  const [redirectError, setRedirectError] = useState('');

  // Workers Routes State
  const [workerRoutes, setWorkerRoutes] = useState<any[]>([]);
  const [workerRoutesLoading, setWorkerRoutesLoading] = useState(false);
  const [workerModalOpen, setWorkerModalOpen] = useState(false);
  const [workerPattern, setWorkerPattern] = useState('');
  const [workerScript, setWorkerScript] = useState('');
  const [workerActionLoading, setWorkerActionLoading] = useState(false);
  const [workerError, setWorkerError] = useState('');

  // IP Access Rules State
  const [ipAccessRules, setIpAccessRules] = useState<any[]>([]);
  const [ipAccessRulesLoading, setIpAccessRulesLoading] = useState(false);
  const [ipAccessModalOpen, setIpAccessModalOpen] = useState(false);
  const [ipAccessMode, setIpAccessMode] = useState<string>('block');
  const [ipAccessTarget, setIpAccessTarget] = useState<string>('ip');
  const [ipAccessValue, setIpAccessValue] = useState('');
  const [ipAccessNotes, setIpAccessNotes] = useState('');
  const [ipAccessActionLoading, setIpAccessActionLoading] = useState(false);
  const [ipAccessError, setIpAccessError] = useState('');

  // Drag and Drop States
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [draggedType, setDraggedType] = useState<'cache' | 'security' | 'redirect' | null>(null);

  // Trigger brief success notification
  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  // Live validation on rule expression change
  useEffect(() => {
    if (!ruleExpr) {
      setRuleValidationError(null);
      return;
    }
    const result = validateRuleExpression(ruleExpr);
    if (!result.valid) {
      setRuleValidationError(result.error || 'Invalid syntax');
    } else {
      setRuleValidationError(null);
    }
  }, [ruleExpr]);

  // Fetch Zone metadata
  const fetchZoneData = useCallback(async () => {
    try {
      const res = await fetch('/api/cf/zones');
      if (!res.ok) throw new Error('Failed to fetch zones list');
      const data: ZoneInfo[] = await res.json();
      setAllZones(data);
      const match = data.find((z) => z.id === zoneId);
      if (!match) throw new Error('Zone not found in your account');
      setZone(match);
    } catch (err: any) {
      setError(err.message || 'Failed to load domain');
    }
  }, [zoneId]);

  // Fetch DNS Records
  const fetchDnsRecords = useCallback(async () => {
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/dns`);
      if (!res.ok) throw new Error('Failed to fetch DNS records');
      const data = await res.json();
      setDnsRecords(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load DNS records');
    }
  }, [zoneId]);

  // Fetch Development Mode setting
  const fetchCacheSettings = useCallback(async () => {
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/cache`);
      if (!res.ok) throw new Error('Failed to fetch cache settings');
      const data = await res.json();
      if (data.development_mode && data.development_mode.value) {
        setDevMode(data.development_mode.value);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load Cache configurations');
    }
  }, [zoneId]);

  // Fetch Cache and WAF Rulesets
  const fetchRulesets = useCallback(async () => {
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/rulesets`);
      if (!res.ok) throw new Error('Failed to fetch rulesets');
      const data = await res.json();
      
      setRawRulesetsData(data);
      setCacheRules(data.cacheRuleset?.rules || []);
      setSecurityRules(data.securityRuleset?.rules || []);
      setSelectedCacheRuleIds([]);
      setSelectedSecurityRuleIds([]);
    } catch (err: any) {
      setError(err.message || 'Failed to load Cache/Security Rules');
    }
  }, [zoneId, setSelectedCacheRuleIds, setSelectedSecurityRuleIds]);

  // Fetch Security Level
  const fetchSecurityLevel = useCallback(async () => {
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/security`);
      if (!res.ok) throw new Error('Failed to fetch security settings');
      const data = await res.json();
      if (data.security_level && data.security_level.value) {
        setSecurityLevel(data.security_level.value);
      }
    } catch (err: any) {
      console.error('Failed to load security level:', err);
    }
  }, [zoneId]);

  // Toggle Under Attack Mode
  const handleToggleUnderAttack = async () => {
    if (!zone || !zone.permissions || !zone.permissions.includes('rules')) {
      setError('Access denied: You do not have permission to modify security settings.');
      return;
    }
    setSecurityLevelLoading(true);
    setError('');
    const newValue = securityLevel === 'under_attack' ? 'medium' : 'under_attack';
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/security`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: newValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update security level');
      setSecurityLevel(newValue);
      notifySuccess(`Under Attack Mode is now ${newValue === 'under_attack' ? 'ENABLED' : 'DISABLED'}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSecurityLevelLoading(false);
    }
  };

  // Fetch Analytics Data
  const fetchAnalytics = useCallback(async (selectedRange = timeRange, filters = trafficFilters) => {
    setAnalyticsLoading(true);
    setAnalyticsError('');
    try {
      const encodedFilters = encodeURIComponent(JSON.stringify(filters));
      const res = await fetch(`/api/cf/zones/${zoneId}/analytics?timeRange=${selectedRange}&filters=${encodedFilters}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch analytics');
      setAnalyticsData(data);
      if (data.settings) {
        setSupportedRanges({
          m1: data.settings.httpRequests1mGroups,
          h1: data.settings.httpRequests1hGroups,
          d1: data.settings.httpRequests1dGroups,
        });
      }
    } catch (err: any) {
      setAnalyticsError(err.message || 'An error occurred while loading analytics.');
    } finally {
      setAnalyticsLoading(false);
    }
  }, [zoneId, timeRange, trafficFilters]);

  // Traffic Filter Handlers
  const handleAddFilterSubmit = () => {
    let val = draftValue;
    if (draftField === 'ipVersion' && !val) val = '4';
    if (draftField === 'method' && !val) val = 'GET';
    if (draftField === 'protocol' && !val) val = 'HTTP/2';

    if (!val.trim()) return;

    const newFilter = {
      id: Math.random().toString(36).substring(2, 9),
      field: draftField,
      operator: draftOperator,
      value: val.trim(),
    };

    const nextFilters = [...trafficFilters, newFilter];
    setTrafficFilters(nextFilters);
    fetchAnalytics(timeRange, nextFilters);
    setAddFilterModalOpen(false);
    setDraftValue('');
  };

  const handleRemoveFilter = (id: string) => {
    const nextFilters = trafficFilters.filter(f => f.id !== id);
    setTrafficFilters(nextFilters);
    fetchAnalytics(timeRange, nextFilters);
  };

  const handleClearAllFilters = () => {
    setTrafficFilters([]);
    fetchAnalytics(timeRange, []);
  };

  const handleQuickFilter = (field: string, value: string) => {
    if (trafficFilters.some(f => f.field === field && f.value === value)) return;
    const newFilter = {
      id: Math.random().toString(36).substring(2, 9),
      field,
      operator: 'equals',
      value,
    };
    const nextFilters = [...trafficFilters, newFilter];
    setTrafficFilters(nextFilters);
    fetchAnalytics(timeRange, nextFilters);
  };

  // Fetch SSL/TLS & Speed Settings
  const fetchSettings = useCallback(async () => {
    setSslSettingsLoading(true);
    setSslSettingsError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/settings`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load settings');
      
      if (data.ssl && data.ssl.value) setSslSetting(data.ssl.value);
      if (data.always_use_https && data.always_use_https.value) setAlwaysUseHttps(data.always_use_https.value);
      if (data.browser_cache_ttl && data.browser_cache_ttl.value !== undefined) {
        const ttlVal = data.browser_cache_ttl.value;
        setBrowserCacheTtl(ttlVal);
        const standardTtls = [0, 30, 60, 300, 1200, 1800, 3600, 7200, 10800, 14400, 28800, 43200, 57600, 72000, 86400, 172800, 259200, 345600, 432000, 691200, 1209600, 2592000, 5184000, 15552000, 31536000];
        setIsCustomTtl(!standardTtls.includes(ttlVal));
      }
      
      if (data.security_header && data.security_header.value?.strict_transport_security) {
        const sts = data.security_header.value.strict_transport_security;
        setHstsEnabled(sts.enabled);
        setHstsMaxAge(sts.max_age);
        setHstsSubdomains(sts.include_subdomains);
        setHstsPreload(sts.preload);
        setHstsNoSniff(sts.nosniff);
      } else {
        setHstsEnabled(false);
      }
    } catch (err: any) {
      console.error('Failed to load settings:', err);
      setSslSettingsError(err.message || 'Failed to fetch settings');
    } finally {
      setSslSettingsLoading(false);
    }
  }, [zoneId]);

  // Update Zone Settings
  const handleUpdateSetting = async (settingName: string, value: any) => {
    setError('');
    try {
      if (settingName === 'browser_cache_ttl') {
        setBrowserCacheTtlLoading(true);
      } else {
        setSslSettingsLoading(true);
      }

      const res = await fetch(`/api/cf/zones/${zoneId}/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setting: settingName, value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to update ${settingName}`);
      
      notifySuccess(`Successfully updated ${settingName.replace(/_/g, ' ')}`);
      await fetchSettings();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSslSettingsLoading(false);
      setBrowserCacheTtlLoading(false);
    }
  };

  // Fetch Redirect Rules
  const fetchRedirects = useCallback(async () => {
    setRedirectRulesLoading(true);
    setRedirectError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/redirects`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch redirect rules');
      setRedirectRules(data.redirectRuleset?.rules || []);
      setSelectedRedirectRuleIds([]);
    } catch (err: any) {
      setRedirectError(err.message);
    } finally {
      setRedirectRulesLoading(false);
    }
  }, [zoneId]);

  // Submit Redirect Rule
  const handleRedirectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redirectExpr || !redirectTargetUrl) {
      setError('Expression and Target URL are required');
      return;
    }
    setRedirectActionLoading(true);
    setError('');
    
    const isEdit = !!editingRedirect;
    const body = {
      action: isEdit ? 'edit' : 'add',
      ruleId: editingRedirect?.id,
      ruleData: {
        expression: redirectExpr,
        description: redirectDesc,
        enabled: true,
        action_parameters: {
          from_value: {
            status_code: Number(redirectStatusCode),
            target_url: {
              value: redirectTargetUrl,
            },
            preserve_query_string: redirectPreserveQuery,
          }
        }
      }
    };

    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/redirects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to modify redirect rule');
      notifySuccess(isEdit ? 'Redirect rule updated' : 'Redirect rule deployed');
      setRedirectModalOpen(false);
      fetchRedirects();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRedirectActionLoading(false);
    }
  };

  // Delete Redirect Rule
  const handleRedirectDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this redirect rule?')) return;
    setError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/redirects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', ruleId: id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete redirect rule');
      notifySuccess('Redirect rule deleted');
      fetchRedirects();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRedirectBulkDelete = async (ids: string[]) => {
    if (ids.length === 0) return;
    if (!confirm(`Are you sure you want to delete ${ids.length} selected redirect rule(s)?`)) return;
    setError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/redirects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_delete', ruleIds: ids }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to bulk delete redirect rules');
      notifySuccess('Selected redirect rules deleted');
      setSelectedRedirectRuleIds([]);
      fetchRedirects();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Fetch Workers Routes
  const fetchWorkers = useCallback(async () => {
    setWorkerRoutesLoading(true);
    setWorkerError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/workers`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch worker routes');
      setWorkerRoutes(data);
    } catch (err: any) {
      setWorkerError(err.message);
    } finally {
      setWorkerRoutesLoading(false);
    }
  }, [zoneId]);

  // Submit Worker Route
  const handleWorkerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workerPattern) {
      setError('Route pattern is required');
      return;
    }
    setWorkerActionLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/workers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', pattern: workerPattern, script: workerScript }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create worker route');
      notifySuccess('Worker route created successfully');
      setWorkerModalOpen(false);
      fetchWorkers();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setWorkerActionLoading(false);
    }
  };

  // Delete Worker Route
  const handleWorkerDelete = async (routeId: string) => {
    if (!confirm('Are you sure you want to delete this Worker Route?')) return;
    setError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/workers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', routeId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete worker route');
      notifySuccess('Worker route deleted');
      fetchWorkers();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Fetch IP Access Rules
  const fetchIpRules = useCallback(async () => {
    setIpAccessRulesLoading(true);
    setIpAccessError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/ip-rules`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch IP access rules');
      setIpAccessRules(data);
    } catch (err: any) {
      setIpAccessError(err.message);
    } finally {
      setIpAccessRulesLoading(false);
    }
  }, [zoneId]);

  // Submit IP Access Rule
  const handleIpRuleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ipAccessValue) {
      setError('Value (IP/CIDR/Country) is required');
      return;
    }
    setIpAccessActionLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/ip-rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          mode: ipAccessMode,
          configuration: {
            target: ipAccessTarget,
            value: ipAccessValue,
          },
          notes: ipAccessNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create IP access rule');
      notifySuccess('IP Access rule deployed successfully');
      setIpAccessModalOpen(false);
      fetchIpRules();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIpAccessActionLoading(false);
    }
  };

  // Delete IP Access Rule
  const handleIpRuleDelete = async (ruleId: string) => {
    if (!confirm('Are you sure you want to delete this IP access rule?')) return;
    setError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/ip-rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', ruleId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete IP access rule');
      notifySuccess('IP Access rule deleted');
      fetchIpRules();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Bulk Delete IP Access Rules
  const handleIpAccessRuleBulkDelete = async (ruleIds: string[]) => {
    if (!confirm(`Are you sure you want to delete ${ruleIds.length} IP Access Rule(s)?`)) return;
    setIpAccessRulesLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/ip-rules`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_delete', ruleIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to bulk delete IP access rules');
      notifySuccess(`Deleted ${ruleIds.length} IP access rule(s)`);
      setSelectedIpAccessRuleIds([]);
      fetchIpRules();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIpAccessRulesLoading(false);
    }
  };

  // Initialize and load everything
  const loadAllData = useCallback(async () => {
    setLoading(true);
    setError('');
    
    await Promise.all([
      fetchZoneData(),
      fetchDnsRecords(),
      fetchCacheSettings(),
      fetchRulesets(),
      fetchSecurityLevel(),
      fetchSettings(),
      fetchRedirects(),
      fetchWorkers(),
      fetchIpRules()
    ]);
    
    setLoading(false);
  }, [
    fetchZoneData,
    fetchDnsRecords,
    fetchCacheSettings,
    fetchRulesets,
    fetchSecurityLevel,
    fetchSettings,
    fetchRedirects,
    fetchWorkers,
    fetchIpRules
  ]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Load analytics when the analytics tab is active or timeRange / trafficFilters changes
  useEffect(() => {
    if (activeTab === 'analytics') {
      fetchAnalytics(timeRange, trafficFilters);
      fetchSecurityLevel();
      fetchAutoBlockData();
    }
  }, [activeTab, timeRange, trafficFilters, fetchAnalytics, fetchSecurityLevel, fetchAutoBlockData]);

  // Toggle Development Mode
  const handleToggleDevMode = async () => {
    if (!zone || !zone.permissions || !zone.permissions.includes('cache')) {
      setError('Access denied: You do not have permission to modify cache settings.');
      return;
    }
    setDevModeLoading(true);
    const newValue = devMode === 'on' ? 'off' : 'on';
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/cache`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_dev_mode', value: newValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update Development Mode');
      setDevMode(newValue);
      notifySuccess(`Development Mode is now toggled ${newValue.toUpperCase()}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setDevModeLoading(false);
    }
  };

  // Cache Purging Actions
  const handlePurge = async (purgeEverything: boolean) => {
    if (!zone || !zone.permissions || !zone.permissions.includes('cache')) {
      setError('Access denied: You do not have permission to modify cache settings.');
      return;
    }
    setIsPurging(true);
    setError('');
    
    const body: any = { action: 'purge' };
    if (purgeEverything) {
      body.purge_everything = true;
    } else {
      const files = purgeInput.split('\n').map((u) => u.trim()).filter((u) => u.length > 0);
      if (files.length === 0) {
        setError('Please list at least one URL to purge.');
        setIsPurging(false);
        return;
      }
      body.files = files;
    }

    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/cache`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Purge failed');
      
      notifySuccess(purgeEverything ? 'Cache Purged Completely!' : 'URLs Purged Successfully!');
      setPurgeInput('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsPurging(false);
    }
  };

  // DNS CRUD Submissions
  const handleDnsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zone || !zone.permissions || !zone.permissions.includes('dns')) {
      setError('Access denied: You do not have permission to modify DNS records.');
      return;
    }
    if (!dnsName || !dnsContent) {
      setError('Name and Content are required');
      return;
    }

    setDnsActionLoading(true);
    setError('');

    const isEdit = !!editingDns;
    const url = `/api/cf/zones/${zoneId}/dns`;
    const method = isEdit ? 'PUT' : 'POST';
    const body = {
      id: editingDns?.id,
      type: dnsType,
      name: dnsName,
      content: dnsContent,
      ttl: Number(dnsTtl),
      proxied: dnsProxied,
    };

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.error || 'DNS Operation failed');

      notifySuccess(isEdit ? 'DNS record updated' : 'DNS record created successfully');
      setDnsModalOpen(false);
      fetchDnsRecords();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setDnsActionLoading(false);
    }
  };

  const handleDnsDelete = async (id: string) => {
    if (!zone || !zone.permissions || !zone.permissions.includes('dns')) {
      setError('Access denied: You do not have permission to modify DNS records.');
      return;
    }
    if (!confirm('Are you sure you want to delete this DNS record?')) return;
    setError('');

    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/dns?id=${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete DNS record');

      notifySuccess('DNS record deleted');
      fetchDnsRecords();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openDnsModal = (record: DnsRecord | null = null) => {
    setError('');
    if (record) {
      setEditingDns(record);
      setDnsType(record.type);
      setDnsName(record.name);
      setDnsContent(record.content);
      setDnsProxied(record.proxied);
      setDnsTtl(record.ttl);
    } else {
      setEditingDns(null);
      setDnsType('A');
      setDnsName('');
      setDnsContent('');
      setDnsProxied(true);
      setDnsTtl(1);
    }
    setDnsModalOpen(true);
  };

  // Rule (Cache/Security) Submissions
  const handleRuleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zone || !zone.permissions || !zone.permissions.includes('rules')) {
      setError('Access denied: You do not have permission to manage rules.');
      return;
    }
    if (!ruleExpr) {
      setError('Rule Expression is required');
      return;
    }

    // Client-side rule validation
    const validationResult = validateRuleExpression(ruleExpr);
    if (!validationResult.valid) {
      setError(validationResult.error || 'Invalid rule expression syntax');
      return;
    }

    setRuleActionLoading(true);
    setError('');

    const isEdit = !!editingRule;
    
    // Construct the rule payload
    const ruleData: any = {
      expression: ruleExpr,
      action: rulePhase === 'http_request_cache_settings' ? 'set_cache_settings' : ruleAction,
      enabled: ruleEnabled,
      description: ruleDesc,
    };

    if (rulePhase === 'http_request_firewall_custom' && ruleAction === 'skip') {
      ruleData.action_parameters = {
        ruleset: 'current',
      };
    }

    // Include Cache parameters if cache rule
    if (rulePhase === 'http_request_cache_settings') {
      ruleData.action_parameters = {
        cache: ruleCacheAction,
      };
      if (ruleCacheAction) {
        const edgeTtlObj: any = {
          mode: ruleTtlMode,
        };
        if (ruleTtlMode === 'override_origin') {
          edgeTtlObj.default = Number(ruleTtl);
        }
        if (ruleStatusCodeTtls.length > 0) {
          edgeTtlObj.status_code_ttl = ruleStatusCodeTtls.map((item) => {
            const range: any = { from: Number(item.from) };
            if (item.to !== undefined && item.to !== null) {
              range.to = Number(item.to);
            }
            return {
              status_code_range: range,
              value: Number(item.value),
            };
          });
        }
        ruleData.action_parameters.edge_ttl = edgeTtlObj;

        if (ruleBrowserTtlMode === 'override_origin') {
          ruleData.action_parameters.browser_ttl = {
            mode: 'override_origin',
            default: Number(ruleBrowserTtl),
          };
        } else {
          ruleData.action_parameters.browser_ttl = {
            mode: 'respect_origin',
          };
        }
      }
    }

    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/rulesets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phase: rulePhase,
          action: isEdit ? 'edit' : 'add',
          ruleId: editingRule?.id,
          ruleData,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rule deploy failed');

      notifySuccess(isEdit ? 'Rule updated successfully' : 'Rule created and deployed');
      setRuleModalOpen(false);
      fetchRulesets();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRuleActionLoading(false);
    }
  };

  const handleRuleDelete = async (phase: any, id: string) => {
    if (!zone || !zone.permissions || !zone.permissions.includes('rules')) {
      setError('Access denied: You do not have permission to manage rules.');
      return;
    }
    if (!confirm('Are you sure you want to delete this rule?')) return;
    setError('');

    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/rulesets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phase,
          action: 'delete',
          ruleId: id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete rule');

      notifySuccess('Rule deleted and ruleset updated');
      fetchRulesets();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRuleBulkDelete = async (phase: 'http_request_cache_settings' | 'http_request_firewall_custom', ids: string[]) => {
    if (ids.length === 0) return;
    if (!zone || !zone.permissions || !zone.permissions.includes('rules')) {
      setError('Access denied: You do not have permission to manage rules.');
      return;
    }
    if (!confirm(`Are you sure you want to delete ${ids.length} selected rule(s)?`)) return;
    setError('');

    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/rulesets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phase,
          action: 'bulk_delete',
          ruleIds: ids,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete rules');

      notifySuccess('Selected rules deleted and ruleset updated');
      if (phase === 'http_request_cache_settings') {
        setSelectedCacheRuleIds([]);
      } else {
        setSelectedSecurityRuleIds([]);
      }
      fetchRulesets();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const openRuleModal = (
    phase: 'http_request_cache_settings' | 'http_request_firewall_custom',
    rule: CloudflareRule | null = null
  ) => {
    setError('');
    setRulePhase(phase);
    
    if (rule) {
      setEditingRule(rule);
      setRuleExpr(rule.expression);
      setRuleDesc(rule.description || '');
      setRuleAction(rule.action);
      setRuleEnabled(rule.enabled);
      setRuleCacheAction(rule.action_parameters?.cache !== false);
      const edgeTtl = rule.action_parameters?.edge_ttl;
      if (edgeTtl) {
        setRuleTtlMode(edgeTtl.mode || 'respect_origin');
        setRuleTtl(edgeTtl.default || 14400);
        const list = edgeTtl.status_code_ttl || [];
        setRuleStatusCodeTtls(list.map((item: any) => {
          const fromVal = item.status_code_range?.from || item.status_code || 200;
          const toVal = item.status_code_range
            ? item.status_code_range.to
            : (item.status_code || undefined);
          return {
            from: fromVal,
            to: toVal,
            value: item.value !== undefined ? item.value : 300
          };
        }));
      } else {
        setRuleTtlMode('respect_origin');
        setRuleTtl(14400);
        setRuleStatusCodeTtls([]);
      }
      const browserTtl = rule.action_parameters?.browser_ttl;
      if (browserTtl) {
        setRuleBrowserTtlMode(browserTtl.mode || 'respect_origin');
        setRuleBrowserTtl(browserTtl.default || 14400);
      } else {
        setRuleBrowserTtlMode('respect_origin');
        setRuleBrowserTtl(14400);
      }
    } else {
      setEditingRule(null);
      setRuleExpr('');
      setRuleDesc('');
      setRuleAction(phase === 'http_request_cache_settings' ? 'set_cache_settings' : 'block');
      setRuleEnabled(true);
      setRuleCacheAction(true);
      setRuleTtlMode('respect_origin');
      setRuleTtl(14400);
      setRuleBrowserTtlMode('respect_origin');
      setRuleBrowserTtl(14400);
      setRuleStatusCodeTtls([]);
    }
    setNewStatusRange('');
    setNewStatusTtl('');
    setRuleModalOpen(true);
  };

  const handleRuleReorder = async (
    phase: 'http_request_cache_settings' | 'http_request_firewall_custom',
    ruleId: string,
    direction: 'up' | 'down'
  ) => {
    if (!zone || !zone.permissions || !zone.permissions.includes('rules')) {
      setError('Access denied: You do not have permission to manage rules.');
      return;
    }
    const rules = phase === 'http_request_cache_settings' ? cacheRules : securityRules;
    const index = rules.findIndex((r) => r.id === ruleId);
    if (index === -1) return;

    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === rules.length - 1) return;

    const newRules = [...rules];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    
    // Swap
    const temp = newRules[index];
    newRules[index] = newRules[targetIndex];
    newRules[targetIndex] = temp;

    // Optimistic Update
    if (phase === 'http_request_cache_settings') {
      setCacheRules(newRules);
    } else {
      setSecurityRules(newRules);
    }

    setError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/rulesets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phase,
          action: 'reorder',
          ruleData: {
            ruleIds: newRules.map(r => r.id),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reorder rules');
      notifySuccess('Rule order updated');

      // Update state with Cloudflare ruleset containing the newly assigned IDs
      if (phase === 'http_request_cache_settings') {
        setCacheRules(data.result?.rules || []);
      } else {
        setSecurityRules(data.result?.rules || []);
      }
    } catch (err: any) {
      setError(err.message);
      // Revert on error
      if (phase === 'http_request_cache_settings') {
        setCacheRules(rules);
      } else {
        setSecurityRules(rules);
      }
    }
  };

  const handleRedirectReorder = async (
    ruleId: string,
    direction: 'up' | 'down'
  ) => {
    const rules = redirectRules;
    const index = rules.findIndex((r) => r.id === ruleId);
    if (index === -1) return;

    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === rules.length - 1) return;

    const newRules = [...rules];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    
    // Swap
    const temp = newRules[index];
    newRules[index] = newRules[targetIndex];
    newRules[targetIndex] = temp;

    // Optimistic Update
    setRedirectRules(newRules);

    setRedirectError('');
    try {
      const res = await fetch(`/api/cf/zones/${zoneId}/redirects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reorder',
          ruleData: {
            ruleIds: newRules.map(r => r.id),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reorder redirect rules');
      notifySuccess('Redirect rule order updated');
      setRedirectRules(data.result?.rules || []);
    } catch (err: any) {
      setRedirectError(err.message);
      // Revert on error
      setRedirectRules(rules);
    }
  };

  const handleDragStart = (e: React.DragEvent, index: number, type: 'cache' | 'security' | 'redirect') => {
    setDraggedIndex(index);
    setDraggedType(type);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleDragOver = (e: React.DragEvent, index: number, type: 'cache' | 'security' | 'redirect') => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent, index: number, type: 'cache' | 'security' | 'redirect') => {
    e.preventDefault();
    if (draggedType !== type || draggedIndex === null || draggedIndex === index) {
      handleDragEnd();
      return;
    }

    const rules = type === 'cache' ? cacheRules : type === 'security' ? securityRules : redirectRules;
    const reordered = [...rules];
    const [draggedItem] = reordered.splice(draggedIndex, 1);
    reordered.splice(index, 0, draggedItem);

    handleDragEnd();

    // Optimistic Update
    if (type === 'cache') {
      setCacheRules(reordered);
    } else if (type === 'security') {
      setSecurityRules(reordered);
    } else {
      setRedirectRules(reordered);
    }

    setError('');
    
    let url = `/api/cf/zones/${zoneId}/rulesets`;
    let bodyData: any = {
      phase: type === 'cache' ? 'http_request_cache_settings' : 'http_request_firewall_custom',
      action: 'reorder',
      ruleData: {
        ruleIds: reordered.map(r => r.id),
      },
    };

    if (type === 'redirect') {
      url = `/api/cf/zones/${zoneId}/redirects`;
      bodyData = {
        action: 'reorder',
        ruleData: {
          ruleIds: reordered.map(r => r.id),
        },
      };
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyData),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reorder rules');
      notifySuccess('Rule order updated');

      // Update state with Cloudflare ruleset containing the newly assigned IDs
      if (type === 'cache') {
        setCacheRules(data.result?.rules || []);
      } else if (type === 'security') {
        setSecurityRules(data.result?.rules || []);
      } else {
        setRedirectRules(data.result?.rules || []);
      }
    } catch (err: any) {
      if (type === 'redirect') {
        setRedirectError(err.message);
      } else {
        setError(err.message);
      }
      // Revert on error
      if (type === 'cache') {
        setCacheRules(rules);
      } else if (type === 'security') {
        setSecurityRules(rules);
      } else {
        setRedirectRules(rules);
      }
    }
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDraggedType(null);
  };

  // Clone Rule to Multiple Domains Helpers
  const openCloneModal = (
    phase: 'http_request_cache_settings' | 'http_request_firewall_custom',
    rule: CloudflareRule
  ) => {
    setError('');
    setCloneRulePhase(phase);
    setRuleToClone(rule);
    setSelectedZoneIdsToClone([]);
    setCloneStatus({});
    setCloneSearchText('');
    setCloneModalOpen(true);
  };

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleToClone || selectedZoneIdsToClone.length === 0) return;

    setCloneLoading(true);
    setError('');

    // Prepare clean payload
    const cleanRuleData: any = {
      expression: ruleToClone.expression,
      action: ruleToClone.action,
      enabled: ruleToClone.enabled,
      description: ruleToClone.description || '',
    };

    if (ruleToClone.action_parameters) {
      cleanRuleData.action_parameters = ruleToClone.action_parameters;
    }

    // Initialize statuses for all selected zones to 'pending'
    const initialStatuses: { [zoneId: string]: string } = {};
    selectedZoneIdsToClone.forEach((id) => {
      initialStatuses[id] = 'pending';
    });
    setCloneStatus(initialStatuses);

    try {
      const results = await Promise.all(
        selectedZoneIdsToClone.map(async (targetZoneId) => {
          // Set to 'loading'
          setCloneStatus((prev) => ({ ...prev, [targetZoneId]: 'loading' }));
          
          try {
            const targetZone = allZones.find((z) => z.id === targetZoneId);
            const tokenId = targetZone ? targetZone.tokenId : undefined;

            const res = await fetch(`/api/cf/zones/${targetZoneId}/rulesets`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                phase: cloneRulePhase,
                action: 'add',
                ruleData: cleanRuleData,
                tokenId,
              }),
            });
            const data = await res.json();
            if (!res.ok) {
              throw new Error(data.error || 'Failed to apply rule');
            }
            setCloneStatus((prev) => ({ ...prev, [targetZoneId]: 'success' }));
            return { id: targetZoneId, success: true };
          } catch (err: any) {
            console.error(`Error cloning rule to zone ${targetZoneId}:`, err);
            const errMsg = err.message || 'Deployment error';
            setCloneStatus((prev) => ({ ...prev, [targetZoneId]: errMsg }));
            return { id: targetZoneId, success: false, error: errMsg };
          }
        })
      );

      const failed = results.filter((r) => !r.success);
      if (failed.length === 0) {
        notifySuccess(`Successfully applied rule to ${selectedZoneIdsToClone.length} domain(s)!`);
        setCloneModalOpen(false);
      } else {
        setError(`Rule deployment failed on ${failed.length} domain(s). Check the list for details.`);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred during rule cloning.');
    } finally {
      setCloneLoading(false);
    }
  };

  // Copying Rules helpers
  const fetchTokensForCopy = useCallback(async () => {
    try {
      const res = await fetch('/api/tokens');
      if (res.ok) {
        const data = await res.json();
        setTokens(data);
      }
    } catch (err) {
      console.error('Failed to load tokens for copy modal', err);
    }
  }, []);

  const fetchZonesForCopy = useCallback(async () => {
    try {
      const res = await fetch('/api/cf/zones');
      if (res.ok) {
        const data = await res.json();
        // Filter out the current zone so we don't copy from ourselves
        const filtered = data.filter((z: any) => z.id !== zoneId);
        setCopySourceZones(filtered);
        if (filtered.length > 0) {
          setCopySourceZoneId(filtered[0].id);
          setCopySourceToken(filtered[0].tokenId);
        }
      }
    } catch (err) {
      console.error('Failed to load all zones for copy modal', err);
    }
  }, [zoneId]);

  const openCopyModal = () => {
    setError('');
    setSelectedRulesToCopy([]);
    setCopySourceRules({ cache: [], security: [] });
    setCopySourceZoneId('');
    setCopySourceToken('all');
    fetchTokensForCopy();
    fetchZonesForCopy();
    setCopyModalOpen(true);
  };

  const handleTokenChangeForCopy = (tokenId: string) => {
    setCopySourceToken(tokenId);
    const zones = tokenId === 'all'
      ? copySourceZones
      : copySourceZones.filter((z: any) => z.tokenId === tokenId);
    
    if (zones.length > 0) {
      setCopySourceZoneId(zones[0].id);
    } else {
      setCopySourceZoneId('');
    }
  };

  const handleDomainChangeForCopy = (zoneId: string) => {
    setCopySourceZoneId(zoneId);
    const selectedZone = copySourceZones.find((z: any) => z.id === zoneId);
    if (selectedZone) {
      setCopySourceToken(selectedZone.tokenId);
    }
  };

  // Fetch rulesets for source zone
  useEffect(() => {
    if (!copySourceZoneId) {
      setCopySourceRules({ cache: [], security: [] });
      return;
    }
    const fetchRulesForZone = async () => {
      setCopySourceRulesLoading(true);
      try {
        const selectedZone = copySourceZones.find((z) => z.id === copySourceZoneId);
        const tokenIdToUse = selectedZone ? selectedZone.tokenId : copySourceToken;
        if (!tokenIdToUse || tokenIdToUse === 'all') {
          setCopySourceRulesLoading(false);
          return;
        }

        const res = await fetch(`/api/cf/zones/${copySourceZoneId}/rulesets?tokenId=${tokenIdToUse}`);
        if (res.ok) {
          const data = await res.json();
          setCopySourceRules({
            cache: data.cacheRuleset?.rules || [],
            security: data.securityRuleset?.rules || [],
          });
        }
      } catch (err) {
        console.error('Failed to load rules for source zone', err);
      } finally {
        setCopySourceRulesLoading(false);
      }
    };
    fetchRulesForZone();
  }, [copySourceZoneId, copySourceToken, copySourceZones]);

  const handleCopyRules = async () => {
    if (selectedRulesToCopy.length === 0) return;
    if (!zone || !zone.permissions || !zone.permissions.includes('rules')) {
      setError('Access denied: You do not have permission to manage rules.');
      return;
    }
    setCopyActionLoading(true);
    setError('');

    const selectedCacheRules = copySourceRules.cache.filter((r) => selectedRulesToCopy.includes(r.id));
    const selectedSecurityRules = copySourceRules.security.filter((r) => selectedRulesToCopy.includes(r.id));

    try {
      // 1. Copy selected Cache rules
      if (selectedCacheRules.length > 0) {
        const res = await fetch(`/api/cf/zones/${zoneId}/rulesets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phase: 'http_request_cache_settings',
            action: 'bulk_add',
            ruleData: { rules: selectedCacheRules },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to copy Cache Rules');
      }

      // 2. Copy selected WAF rules
      if (selectedSecurityRules.length > 0) {
        const res = await fetch(`/api/cf/zones/${zoneId}/rulesets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phase: 'http_request_firewall_custom',
            action: 'bulk_add',
            ruleData: { rules: selectedSecurityRules },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to copy WAF Custom Rules');
      }

      notifySuccess('Selected rules copied and deployed successfully!');
      setCopyModalOpen(false);
      fetchRulesets();
    } catch (err: any) {
      setError(err.message || 'An error occurred during rules migration.');
    } finally {
      setCopyActionLoading(false);
    }
  };

  // Filter DNS
  const filteredDns = dnsRecords.filter((r) => 
    r.name.toLowerCase().includes(dnsSearch.toLowerCase()) ||
    r.content.toLowerCase().includes(dnsSearch.toLowerCase()) ||
    r.type.toLowerCase().includes(dnsSearch.toLowerCase())
  );

  return (
    <>
      <div className="max-w-6xl mx-auto flex flex-col gap-6 animate-fade-in relative pb-12">
      {/* Success Notification Banner */}
      {successMsg && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2.5 bg-emerald-500 text-white px-4 py-3 rounded-xl shadow-2xl animate-bounce">
          <CheckCircle className="w-5 h-5 shrink-0" />
          <span className="text-sm font-semibold">{successMsg}</span>
        </div>
      )}

      {/* Back button and page title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link 
            href="/" 
            className="p-2.5 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 rounded-xl text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          {zone && (
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-2xl font-bold text-zinc-100 tracking-tight">{zone.name}</h2>
                <span className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full border ${
                  zone.status === 'active' 
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
                    : 'bg-yellow-500/10 border-yellow-500/20 text-yellow-400'
                }`}>
                  {zone.status}
                </span>
              </div>
              <p className="text-xs text-zinc-500 font-mono mt-0.5">ID: {zone.id}</p>
            </div>
          )}
        </div>

        <button
          onClick={loadAllData}
          disabled={loading}
          className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 px-4 py-2 rounded-xl text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Details</span>
        </button>
      </div>

      {/* Global Errors Banner */}
      {error && (
        <div className="flex items-start gap-3 bg-rose-500/10 border border-rose-500/20 text-rose-500 p-4 rounded-xl">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="flex flex-col gap-0.5">
            <span className="font-semibold text-sm">Action Error</span>
            <span className="text-xs text-rose-400 break-all">{error}</span>
          </div>
          <button onClick={() => setError('')} className="ml-auto text-zinc-500 hover:text-rose-500">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Tab Links */}
      <div className="flex border-b border-zinc-800 gap-1 overflow-x-auto pb-px">
        {[
          { id: 'overview', label: 'Overview', icon: Globe },
          { id: 'dns', label: 'DNS Manager', icon: Server, permission: 'dns' },
          { id: 'cache', label: 'Cache Control', icon: Settings, permission: 'cache' },
          { id: 'rules', label: 'Rules & WAF', icon: Shield, permission: 'rules' },
          { id: 'ssl', label: 'SSL/TLS', icon: Lock, permission: 'cache' },
          { id: 'workers', label: 'Workers', icon: Zap, permission: 'rules' },
          { id: 'analytics', label: 'Traffic & Analytics', icon: Activity, permission: 'rules' },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          const hasPerm = !tab.permission || (!!zone?.permissions && zone.permissions.includes(tab.permission));
          return (
            <button
              key={tab.id}
              onClick={() => {
                if (!hasPerm) {
                  setError(`Access denied: You do not have permissions to access ${tab.label}.`);
                  return;
                }
                setError('');
                setActiveTab(tab.id as any);
              }}
              className={`flex items-center gap-2 px-5 py-3 border-b-2 font-medium text-sm transition-all whitespace-nowrap cursor-pointer ${
                !hasPerm
                  ? 'border-transparent text-zinc-600 cursor-not-allowed opacity-50'
                  : active
                  ? 'border-orange-500 text-orange-500'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {!hasPerm && <Lock className="w-3 h-3 text-zinc-650 ml-1" />}
            </button>
          );
        })}
      </div>

      {/* TABS CONTENT PANELS */}
      {loading ? (
        <div className="py-32 flex flex-col items-center justify-center gap-3 text-zinc-500 bg-zinc-900/10 border border-zinc-850 rounded-2xl">
          <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
          <span className="text-sm">Fetching zone details...</span>
        </div>
      ) : (
        <div className="flex flex-col gap-6 animate-fade-in">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && zone && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Domain Metadata Info */}
              <div className="lg:col-span-2 bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6">
                <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-orange-500" />
                  <span>Domain Properties</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
                  <div className="bg-zinc-950/60 p-4 rounded-xl border border-zinc-850 flex flex-col gap-1">
                    <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider">Setup Type</span>
                    <span className="font-semibold text-zinc-300">
                      {zone.type === 'full' ? 'Full Setup (Authoritative DNS)' : 'CNAME Setup (Partial DNS)'}
                    </span>
                  </div>
                  
                  <div className="bg-zinc-950/60 p-4 rounded-xl border border-zinc-850 flex flex-col gap-1">
                    <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider">Status</span>
                    <span className="font-semibold text-zinc-300 capitalize">{zone.status}</span>
                  </div>

                  <div className="bg-zinc-950/60 p-4 rounded-xl border border-zinc-850 flex flex-col gap-1">
                    <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider">Proxy Status</span>
                    <span className="font-semibold text-zinc-300">
                      {zone.paused ? '⏸️ Cloudflare Disabled (DNS Only)' : '🧡 Proxied & Secured'}
                    </span>
                  </div>

                  <div className="bg-zinc-950/60 p-4 rounded-xl border border-zinc-850 flex flex-col gap-1">
                    <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider">Development Mode</span>
                    <span className="font-semibold text-zinc-300 uppercase">
                      {devMode === 'on' ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider px-1">Original Name Servers</span>
                  <div className="bg-zinc-950/60 p-4 rounded-xl border border-zinc-850">
                    <ul className="font-mono text-xs text-zinc-400 flex flex-col gap-1">
                      {zone.original_name_servers?.map((ns, idx) => (
                        <li key={idx} className="truncate">• {ns}</li>
                      )) || <li className="text-zinc-600">None</li>}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Nameservers card */}
              <div className="lg:col-span-1 bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-5">
                <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-orange-500" />
                  <span>Cloudflare Nameservers</span>
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Your domain must point to these primary nameservers in your registrar panel to enable proxy caching and custom security features.
                </p>

                <div className="flex flex-col gap-2 font-mono text-xs">
                  {zone.name_servers?.map((ns) => (
                    <div 
                      key={ns}
                      className="bg-zinc-950 border border-zinc-850 px-4 py-3 rounded-xl flex items-center justify-between text-zinc-300 font-bold"
                    >
                      <span className="truncate">{ns}</span>
                    </div>
                  )) || (
                    <div className="text-center py-6 text-zinc-600 border border-dashed border-zinc-800 rounded-xl">
                      Nameservers not loaded
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DNS MANAGER */}
          {activeTab === 'dns' && zone?.permissions?.includes('dns') && (
            <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                <div className="relative flex-1 max-w-md">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 text-xs">🔍</span>
                  <input
                    type="text"
                    placeholder="Search DNS records..."
                    value={dnsSearch}
                    onChange={(e) => setDnsSearch(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-850 pl-8 pr-4 py-2 rounded-xl text-xs focus:outline-none focus:border-orange-500 transition-colors"
                  />
                </div>

                <button
                  onClick={() => openDnsModal()}
                  className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white font-semibold px-4 py-2 rounded-xl text-xs transition-colors cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Record</span>
                </button>
              </div>

              {/* DNS Table */}
              <div className="overflow-x-auto border border-zinc-850 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-zinc-950 text-zinc-400 font-bold border-b border-zinc-850">
                      <th className="p-4 w-20">Type</th>
                      <th className="p-4">Name</th>
                      <th className="p-4 max-w-xs md:max-w-sm truncate">Value</th>
                      <th className="p-4 w-24">TTL</th>
                      <th className="p-4 w-28 text-center">Proxy</th>
                      <th className="p-4 w-24 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-850 bg-zinc-900/25">
                    {filteredDns.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-zinc-500">
                          No DNS records found.
                        </td>
                      </tr>
                    ) : (
                      filteredDns.map((record) => (
                        <tr key={record.id} className="hover:bg-zinc-800/10 transition-colors">
                          <td className="p-4 font-bold">
                            <span className="bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded font-mono">
                              {record.type}
                            </span>
                          </td>
                          <td className="p-4 font-semibold text-zinc-200">{record.name}</td>
                          <td className="p-4 font-mono text-zinc-400 break-all max-w-xs">{record.content}</td>
                          <td className="p-4 text-zinc-400">{record.ttl === 1 ? 'Auto' : `${record.ttl}s`}</td>
                          <td className="p-4">
                            <div className="flex items-center justify-center">
                              {record.proxied ? (
                                <span className="bg-orange-500/10 border border-orange-500/20 text-orange-500 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <Zap className="w-3 h-3 fill-orange-500" />
                                  <span>Proxied</span>
                                </span>
                              ) : (
                                <span className="bg-zinc-800 text-zinc-500 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <Sliders className="w-3 h-3" />
                                  <span>DNS Only</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-4">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openDnsModal(record)}
                                className="p-2 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                                title="Edit record"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDnsDelete(record.id)}
                                className="p-2 text-zinc-400 hover:text-rose-500 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                                title="Delete record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: CACHE CONTROL */}
          {activeTab === 'cache' && zone?.permissions?.includes('cache') && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in">
              {/* Purge Cache Panel */}
              <div className="lg:col-span-2 bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6">
                <div>
                  <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-orange-500" />
                    <span>Purge Cached Assets</span>
                  </h3>
                  <p className="text-xs text-zinc-500 mt-1">
                    Force Cloudflare to drop currently cached responses and pull fresh files from origin.
                  </p>
                </div>

                <div className="bg-zinc-950/50 border border-zinc-850 p-6 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="max-w-md">
                    <h4 className="font-bold text-sm text-zinc-300">Purge Everything</h4>
                    <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                      Removes ALL assets from Cloudflare edge caches globally. This might temporarily increase server load as assets are rebuilt.
                    </p>
                  </div>
                  
                  <button
                    onClick={() => {
                      if(confirm('Are you sure you want to purge the entire zone cache?')) {
                        handlePurge(true);
                      }
                    }}
                    disabled={isPurging}
                    className="w-full sm:w-auto bg-orange-500 hover:bg-orange-600 text-white font-bold px-5 py-2.5 rounded-xl text-xs disabled:opacity-50 transition-colors cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {isPurging && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Purge Everything</span>
                  </button>
                </div>

                <div className="flex flex-col gap-3">
                  <div className="flex flex-col">
                    <h4 className="font-bold text-sm text-zinc-350">Purge Individual Files by URL</h4>
                    <span className="text-xs text-zinc-500 mt-0.5">
                      Input specific file URLs to purge (one absolute URL per line).
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    placeholder="https://example.com/assets/main.css&#10;https://example.com/images/banner.png"
                    value={purgeInput}
                    onChange={(e) => setPurgeInput(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-850 p-4 rounded-xl text-xs font-mono focus:outline-none focus:border-orange-500 transition-colors"
                  />
                  <button
                    onClick={() => handlePurge(false)}
                    disabled={isPurging || !purgeInput}
                    className="self-end bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-zinc-200 font-bold px-5 py-2 rounded-xl text-xs disabled:opacity-50 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    {isPurging && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Purge URLs</span>
                  </button>
                </div>
              </div>

              {/* Right column: Dev Mode & Browser Cache TTL */}
              <div className="lg:col-span-1 flex flex-col gap-6">
                {/* Dev Mode toggle card */}
                <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6">
                  <div>
                    <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-orange-500" />
                      <span>Development Mode</span>
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      Temporarily bypass Cloudflare edge cache to immediately review changes to your static content.
                    </p>
                  </div>

                  <div className="flex flex-col gap-4 bg-zinc-950/50 p-5 rounded-2xl border border-zinc-850">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-zinc-300">Active Status</span>
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        devMode === 'on' 
                          ? 'bg-amber-500/10 border-amber-500/20 text-amber-500' 
                          : 'bg-zinc-850 border-zinc-800 text-zinc-500'
                      }`}>
                        {devMode === 'on' ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <button
                      onClick={handleToggleDevMode}
                      disabled={devModeLoading}
                      className={`w-full py-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        devMode === 'on'
                          ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 border border-amber-500/25'
                          : 'bg-orange-500 hover:bg-orange-600 text-white'
                      }`}
                    >
                      {devModeLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : devMode === 'on' ? (
                        <Unlock className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                      <span>{devMode === 'on' ? 'Disable Dev Mode' : 'Enable Dev Mode'}</span>
                    </button>

                    <div className="flex gap-2 text-[10px] text-zinc-500 items-start leading-normal">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-zinc-600 mt-0.5" />
                      <span>
                        Dev mode automatically expires and switches off after 3 hours. Bypasses standard asset caches.
                      </span>
                    </div>
                  </div>
                </div>

                {/* Browser Cache TTL card */}
                <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6">
                  <div>
                    <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-orange-500" />
                      <span>Browser Cache TTL</span>
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      Control how long resources are cached by the visitor's browser.
                    </p>
                  </div>

                  {sslSettingsError ? (
                    <div className="p-5 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-2xl flex items-start gap-3 animate-fade-in text-xs">
                      <Sliders className="w-4.5 h-4.5 mt-0.5 shrink-0" />
                      <div className="flex flex-col gap-0.5">
                        <span className="font-bold text-sm">API Scope Required</span>
                        <span className="text-xs text-amber-400 leading-normal">
                          Your Cloudflare API token needs the <b>Zone:Zone Settings:Edit</b> permission to manage Browser Cache TTL.
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4 bg-zinc-950/50 p-5 rounded-2xl border border-zinc-850">
                      <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold text-zinc-400">Cache Expiration Time</label>
                      <select
                        value={isCustomTtl ? 'custom' : browserCacheTtl}
                        disabled={browserCacheTtlLoading}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'custom') {
                            setIsCustomTtl(true);
                          } else {
                            setIsCustomTtl(false);
                            const numVal = Number(val);
                            setBrowserCacheTtl(numVal);
                            handleUpdateSetting('browser_cache_ttl', numVal);
                          }
                        }}
                        className="w-full bg-zinc-950 border border-zinc-850 px-3 py-2 rounded-xl text-xs font-semibold text-zinc-200 focus:outline-none focus:border-orange-500 transition-colors disabled:opacity-50"
                      >
                        <option value={0}>Bypass Cache (0s)</option>
                        <option value={30}>30 seconds</option>
                        <option value={60}>1 minute</option>
                        <option value={300}>5 minutes</option>
                        <option value={1200}>20 minutes</option>
                        <option value={1800}>30 minutes</option>
                        <option value={3600}>1 hour</option>
                        <option value={7200}>2 hours</option>
                        <option value={10800}>3 hours</option>
                        <option value={14400}>4 hours</option>
                        <option value={28800}>8 hours</option>
                        <option value={43200}>12 hours</option>
                        <option value={57600}>16 hours</option>
                        <option value={72000}>20 hours</option>
                        <option value={86400}>24 hours (1 day)</option>
                        <option value={172800}>2 days</option>
                        <option value={259200}>3 days</option>
                        <option value={345600}>4 days</option>
                        <option value={432000}>5 days</option>
                        <option value={691200}>8 days</option>
                        <option value={1209600}>14 days (2 weeks)</option>
                        <option value={2592000}>1 month</option>
                        <option value={5184000}>2 months</option>
                        <option value={15552000}>6 months</option>
                        <option value={31536000}>1 year</option>
                        <option value="custom">Custom (seconds)</option>
                      </select>
                    </div>

                    {isCustomTtl && (
                      <div className="flex gap-2 items-center mt-1 animate-fade-in">
                        <div className="flex flex-col gap-1.5 flex-1">
                          <label className="text-[10px] font-semibold text-zinc-500">Custom TTL (seconds)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder="Enter seconds (e.g. 600)"
                            value={browserCacheTtl}
                            disabled={browserCacheTtlLoading}
                            onChange={(e) => setBrowserCacheTtl(Number(e.target.value))}
                            className="w-full bg-zinc-950 border border-zinc-850 px-3 py-2 rounded-xl text-xs font-semibold text-zinc-200 focus:outline-none focus:border-orange-500 transition-colors disabled:opacity-50"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={browserCacheTtlLoading}
                          onClick={() => handleUpdateSetting('browser_cache_ttl', browserCacheTtl)}
                          className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs px-4 py-2 rounded-xl disabled:opacity-50 transition-colors cursor-pointer shrink-0 mt-5 h-[38px] flex items-center justify-center font-sans"
                        >
                          Save
                        </button>
                      </div>
                    )}

                    {browserCacheTtlLoading && (
                      <div className="flex items-center gap-1.5 text-[10px] text-orange-500 font-semibold justify-center">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Updating TTL setting...</span>
                      </div>
                    )}
                  </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: RULES & WAF */}
          {activeTab === 'rules' && zone?.permissions?.includes('rules') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fade-in">
              {/* Cache Rules Panel */}
              <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-5">
                <div className="flex justify-between items-start gap-4">
                  <div>
                    <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-orange-500" />
                      <span>Cache Rules</span>
                    </h3>
                    <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                      Override global caching defaults for custom endpoints, extensions, or specific subfolders.
                    </p>
                  </div>
                  
                  <div className="flex gap-2 shrink-0 items-center">
                    {cacheRules.length > 0 && (
                      <button
                        onClick={() => {
                          if (selectedCacheRuleIds.length === cacheRules.length) {
                            setSelectedCacheRuleIds([]);
                          } else {
                            setSelectedCacheRuleIds(cacheRules.map(r => r.id).filter(Boolean) as string[]);
                          }
                        }}
                        className="bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                      >
                        {selectedCacheRuleIds.length === cacheRules.length ? 'Deselect All' : 'Select All'}
                      </button>
                    )}
                    {selectedCacheRuleIds.length > 0 && (
                      <button
                        onClick={() => handleRuleBulkDelete('http_request_cache_settings', selectedCacheRuleIds)}
                        className="flex items-center gap-1 bg-rose-950/35 border border-rose-900 hover:bg-rose-900/40 hover:border-rose-700 text-rose-200 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer animate-fade-in"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        <span>Delete ({selectedCacheRuleIds.length})</span>
                      </button>
                    )}
                    <button
                      onClick={openCopyModal}
                      className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 hover:border-orange-500/30 text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-orange-500" />
                      <span>Copy Rules</span>
                    </button>
                    <button
                      onClick={() => openRuleModal('http_request_cache_settings')}
                      className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 hover:border-orange-500/30 text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-orange-500" />
                      <span>Add Rule</span>
                    </button>
                  </div>
                </div>

                {/* Rules List */}
                <div className="flex flex-col gap-3">
                  {cacheRules.length === 0 ? (
                    <div className="py-12 border border-dashed border-zinc-800 rounded-xl text-center text-xs text-zinc-650">
                      No custom Cache Rules configured in this zone.
                    </div>
                  ) : (
                    cacheRules.map((rule, idx) => (
                      <div 
                        key={rule.id || idx}
                        draggable={true}
                        onDragStart={(e) => handleDragStart(e, idx, 'cache')}
                        onDragOver={(e) => handleDragOver(e, idx, 'cache')}
                        onDragEnter={(e) => {
                          if (draggedType === 'cache') {
                            e.currentTarget.classList.add('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                          }
                        }}
                        onDragLeave={(e) => {
                          e.currentTarget.classList.remove('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                        }}
                        onDrop={(e) => {
                          e.currentTarget.classList.remove('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                          handleDrop(e, idx, 'cache');
                        }}
                        onDragEnd={handleDragEnd}
                        className={`p-4 rounded-xl border flex flex-col gap-2.5 transition-all ${
                          rule.enabled 
                            ? 'bg-zinc-950/40 border-zinc-850' 
                            : 'bg-zinc-950/20 border-zinc-900 opacity-60'
                        } ${
                          draggedIndex === idx && draggedType === 'cache' ? 'opacity-20 border-dashed border-zinc-800 bg-zinc-950/10' : ''
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {/* Drag handle */}
                          <div className="pt-1 shrink-0 cursor-grab text-zinc-650 hover:text-zinc-400 active:cursor-grabbing transition-colors">
                            <GripVertical className="w-4 h-4" />
                          </div>
                          {/* Checkbox */}
                          <div className="pt-1 shrink-0">
                            <input 
                              type="checkbox"
                              checked={selectedCacheRuleIds.includes(rule.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedCacheRuleIds(prev => [...prev, rule.id]);
                                } else {
                                  setSelectedCacheRuleIds(prev => prev.filter(id => id !== rule.id));
                                }
                              }}
                              className="rounded border-zinc-800 bg-zinc-950 text-orange-500 focus:ring-orange-500 focus:ring-offset-zinc-950 w-4 h-4 cursor-pointer"
                            />
                          </div>

                          {/* Rule Content */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <span className="font-semibold text-xs text-zinc-300 block truncate">
                                  {rule.description || `Rule #${idx + 1}`}
                                </span>
                                <span className="font-mono text-[10px] text-zinc-500 block break-all mt-1 bg-zinc-950 px-2 py-1 rounded border border-zinc-900">
                                  {rule.expression}
                                </span>
                              </div>
                              
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() => handleRuleReorder('http_request_cache_settings', rule.id, 'up')}
                                  disabled={idx === 0}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 disabled:opacity-30 disabled:hover:text-zinc-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Move up"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleRuleReorder('http_request_cache_settings', rule.id, 'down')}
                                  disabled={idx === cacheRules.length - 1}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 disabled:opacity-30 disabled:hover:text-zinc-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Move down"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => openCloneModal('http_request_cache_settings', rule)}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Clone to multiple domains"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => openRuleModal('http_request_cache_settings', rule)}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Edit rule"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleRuleDelete('http_request_cache_settings', rule.id)}
                                  className="p-1.5 text-zinc-500 hover:text-rose-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Delete rule"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            
                            <div className="flex items-center justify-between text-[10px] border-t border-zinc-900/50 pt-2 mt-2.5 text-zinc-500">
                              <span className="flex items-center gap-1 font-semibold text-orange-500">
                                <Sliders className="w-3 h-3" />
                                <span>Action: {rule.action_parameters?.cache ? 'Cache Eligible' : 'Bypass Cache'}</span>
                                {rule.action_parameters?.cache && (
                                  <span className="text-[10px] text-zinc-500 ml-2 font-normal flex flex-wrap gap-1.5 items-center">
                                    {rule.action_parameters.edge_ttl && (
                                      <span>
                                        Edge TTL: {
                                          rule.action_parameters.edge_ttl.mode === 'override_origin'
                                            ? `${rule.action_parameters.edge_ttl.default}s`
                                            : 'Respect Origin'
                                        }
                                        {rule.action_parameters.edge_ttl.status_code_ttl && rule.action_parameters.edge_ttl.status_code_ttl.length > 0 && (
                                          <span className="text-zinc-650 font-bold ml-1 text-[9px] bg-zinc-950 px-1.5 py-0.5 rounded border border-zinc-900">
                                            (Overrides: {rule.action_parameters.edge_ttl.status_code_ttl.map((item: any) => {
                                              const range = item.status_code_range 
                                                ? (item.status_code_range.to !== undefined && item.status_code_range.to !== null
                                                    ? (item.status_code_range.from === item.status_code_range.to ? item.status_code_range.from : `${item.status_code_range.from}-${item.status_code_range.to}`)
                                                    : `>=${item.status_code_range.from}`)
                                                : (item.status_code || '');
                                              return `${range}=>${item.value}s`;
                                            }).join(', ')})
                                          </span>
                                        )}
                                      </span>
                                    )}
                                    {rule.action_parameters.browser_ttl && (
                                      <>
                                        <span className="text-zinc-750 font-bold">•</span>
                                        <span>
                                          Browser TTL: {
                                            rule.action_parameters.browser_ttl.mode === 'override_origin'
                                              ? `${rule.action_parameters.browser_ttl.default}s`
                                              : 'Respect Origin'
                                          }
                                        </span>
                                      </>
                                    )}
                                  </span>
                                )}
                              </span>
                              
                              <span>{rule.enabled ? 'Active' : 'Disabled'}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Custom Security Rules Panel (WAF) */}
              <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-5">
                <div className="flex justify-between items-start gap-4">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-orange-500" />
                      <span>Security WAF Rules</span>
                    </h3>
                    <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                      Custom firewall rules to filter, challenge, or outright block malicious traffic/IP addresses.
                    </p>
                  </div>
                  
                  <div className="flex gap-2 shrink-0 items-center">
                    {securityRules.length > 0 && (
                      <button
                        onClick={() => {
                          if (selectedSecurityRuleIds.length === securityRules.length) {
                            setSelectedSecurityRuleIds([]);
                          } else {
                            setSelectedSecurityRuleIds(securityRules.map(r => r.id).filter(Boolean) as string[]);
                          }
                        }}
                        className="bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                      >
                        {selectedSecurityRuleIds.length === securityRules.length ? 'Deselect All' : 'Select All'}
                      </button>
                    )}
                    {selectedSecurityRuleIds.length > 0 && (
                      <button
                        onClick={() => handleRuleBulkDelete('http_request_firewall_custom', selectedSecurityRuleIds)}
                        className="flex items-center gap-1 bg-rose-950/35 border border-rose-900 hover:bg-rose-900/40 hover:border-rose-700 text-rose-200 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer animate-fade-in"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        <span>Delete ({selectedSecurityRuleIds.length})</span>
                      </button>
                    )}
                    <button
                      onClick={openCopyModal}
                      className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 hover:border-orange-500/30 text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-orange-500" />
                      <span>Copy Rules</span>
                    </button>
                    <button
                      onClick={() => openRuleModal('http_request_firewall_custom')}
                      className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 hover:border-orange-500/30 text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-orange-500" />
                      <span>Add Rule</span>
                    </button>
                  </div>
                </div>

                {/* Rules List */}
                <div className="flex flex-col gap-3">
                  {securityRules.length === 0 ? (
                    <div className="py-12 border border-dashed border-zinc-800 rounded-xl text-center text-xs text-zinc-650">
                      No custom WAF Security Rules configured in this zone.
                    </div>
                  ) : (
                    securityRules.map((rule, idx) => (
                      <div 
                        key={rule.id || idx}
                        draggable={true}
                        onDragStart={(e) => handleDragStart(e, idx, 'security')}
                        onDragOver={(e) => handleDragOver(e, idx, 'security')}
                        onDragEnter={(e) => {
                          if (draggedType === 'security') {
                            e.currentTarget.classList.add('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                          }
                        }}
                        onDragLeave={(e) => {
                          e.currentTarget.classList.remove('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                        }}
                        onDrop={(e) => {
                          e.currentTarget.classList.remove('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                          handleDrop(e, idx, 'security');
                        }}
                        onDragEnd={handleDragEnd}
                        className={`p-4 rounded-xl border flex flex-col gap-2.5 transition-all ${
                          rule.enabled 
                            ? 'bg-zinc-950/40 border-zinc-850' 
                            : 'bg-zinc-950/20 border-zinc-900 opacity-60'
                        } ${
                          draggedIndex === idx && draggedType === 'security' ? 'opacity-20 border-dashed border-zinc-800 bg-zinc-950/10' : ''
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          {/* Drag handle */}
                          <div className="pt-1 shrink-0 cursor-grab text-zinc-650 hover:text-zinc-400 active:cursor-grabbing transition-colors">
                            <GripVertical className="w-4 h-4" />
                          </div>
                          {/* Checkbox */}
                          <div className="pt-1 shrink-0">
                            <input 
                              type="checkbox"
                              checked={selectedSecurityRuleIds.includes(rule.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedSecurityRuleIds(prev => [...prev, rule.id]);
                                } else {
                                  setSelectedSecurityRuleIds(prev => prev.filter(id => id !== rule.id));
                                }
                              }}
                              className="rounded border-zinc-800 bg-zinc-950 text-orange-500 focus:ring-orange-500 focus:ring-offset-zinc-950 w-4 h-4 cursor-pointer"
                            />
                          </div>

                          {/* Rule Content */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <span className="font-semibold text-xs text-zinc-300 block truncate">
                                  {rule.description || `Rule #${idx + 1}`}
                                </span>
                                <span className="font-mono text-[10px] text-zinc-500 block break-all mt-1 bg-zinc-950 px-2 py-1 rounded border border-zinc-900">
                                  {rule.expression}
                                </span>
                              </div>
                              
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  onClick={() => handleRuleReorder('http_request_firewall_custom', rule.id, 'up')}
                                  disabled={idx === 0}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 disabled:opacity-30 disabled:hover:text-zinc-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Move up"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleRuleReorder('http_request_firewall_custom', rule.id, 'down')}
                                  disabled={idx === securityRules.length - 1}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 disabled:opacity-30 disabled:hover:text-zinc-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Move down"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => openCloneModal('http_request_firewall_custom', rule)}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Clone to multiple domains"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => openRuleModal('http_request_firewall_custom', rule)}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Edit rule"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleRuleDelete('http_request_firewall_custom', rule.id)}
                                  className="p-1.5 text-zinc-500 hover:text-rose-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                  title="Delete rule"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            
                            <div className="flex items-center justify-between text-[10px] border-t border-zinc-900/50 pt-2 mt-2.5 text-zinc-500">
                              <span className={`flex items-center gap-1 font-semibold capitalize ${
                                rule.action === 'block' ? 'text-rose-455' : 'text-amber-500'
                              }`}>
                                <Shield className="w-3.5 h-3.5" />
                                <span>Action: {rule.action}</span>
                              </span>
                              
                              <span>{rule.enabled ? 'Active' : 'Disabled'}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Redirect Rules Panel */}
              <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-5">
                <div className="flex justify-between items-start gap-4">
                  <div>
                    <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 text-orange-500" />
                      <span>Redirect Rules</span>
                    </h3>
                    <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                      Configure dynamic URL redirects for incoming traffic patterns.
                    </p>
                  </div>
                  
                  <div className="flex gap-2 shrink-0 items-center">
                    {redirectRules.length > 0 && (
                      <button
                        onClick={() => {
                          if (selectedRedirectRuleIds.length === redirectRules.length) {
                            setSelectedRedirectRuleIds([]);
                          } else {
                            setSelectedRedirectRuleIds(redirectRules.map(r => r.id).filter(Boolean) as string[]);
                          }
                        }}
                        className="bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                      >
                        {selectedRedirectRuleIds.length === redirectRules.length ? 'Deselect All' : 'Select All'}
                      </button>
                    )}
                    {selectedRedirectRuleIds.length > 0 && (
                      <button
                        onClick={() => handleRedirectBulkDelete(selectedRedirectRuleIds)}
                        className="flex items-center gap-1 bg-rose-950/35 border border-rose-900 hover:bg-rose-900/40 hover:border-rose-700 text-rose-200 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer animate-fade-in"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        <span>Delete ({selectedRedirectRuleIds.length})</span>
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setEditingRedirect(null);
                        setRedirectExpr('');
                        setRedirectDesc('');
                        setRedirectTargetUrl('');
                        setRedirectStatusCode(301);
                        setRedirectPreserveQuery(true);
                        setRedirectModalOpen(true);
                      }}
                      className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 hover:border-orange-500/30 text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-orange-500" />
                      <span>Add Redirect</span>
                    </button>
                  </div>
                </div>

                {redirectRulesLoading ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-zinc-500 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                    <span>Loading Redirect Rules...</span>
                  </div>
                ) : redirectError ? (
                  <div className="p-4 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-xl flex items-start gap-2.5">
                    <Lock className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="flex flex-col gap-0.5">
                      <span className="font-bold text-xs">API Scope Required</span>
                      <span className="text-[10px] text-amber-400 leading-normal">
                        To manage Redirect Rules, your Cloudflare API token needs the <b>Zone:Rules:Edit</b> permission.
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {redirectRules.length === 0 ? (
                      <div className="py-12 border border-dashed border-zinc-800 rounded-xl text-center text-xs text-zinc-650">
                        No custom Redirect Rules configured in this zone.
                      </div>
                    ) : (
                      redirectRules.map((rule, idx) => (
                        <div 
                          key={rule.id || idx}
                          draggable={true}
                          onDragStart={(e) => handleDragStart(e, idx, 'redirect')}
                          onDragOver={(e) => handleDragOver(e, idx, 'redirect')}
                          onDragEnter={(e) => {
                            if (draggedType === 'redirect') {
                              e.currentTarget.classList.add('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                            }
                          }}
                          onDragLeave={(e) => {
                            e.currentTarget.classList.remove('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                          }}
                          onDrop={(e) => {
                            e.currentTarget.classList.remove('ring-2', 'ring-orange-500/50', 'scale-[1.01]');
                            handleDrop(e, idx, 'redirect');
                          }}
                          onDragEnd={handleDragEnd}
                          className={`p-4 rounded-xl border flex flex-col gap-2.5 transition-all ${
                            rule.enabled 
                              ? 'bg-zinc-950/40 border-zinc-850' 
                              : 'bg-zinc-950/20 border-zinc-900 opacity-60'
                          } ${
                            draggedIndex === idx && draggedType === 'redirect' ? 'opacity-20 border-dashed border-zinc-800 bg-zinc-950/10' : ''
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            {/* Drag handle */}
                            <div className="pt-1 shrink-0 cursor-grab text-zinc-650 hover:text-zinc-400 active:cursor-grabbing transition-colors">
                              <GripVertical className="w-4 h-4" />
                            </div>
                            <div className="pt-1 shrink-0">
                              <input 
                                type="checkbox"
                                checked={selectedRedirectRuleIds.includes(rule.id)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedRedirectRuleIds(prev => [...prev, rule.id]);
                                  } else {
                                    setSelectedRedirectRuleIds(prev => prev.filter(id => id !== rule.id));
                                  }
                                }}
                                className="rounded border-zinc-800 bg-zinc-950 text-orange-500 focus:ring-orange-500 focus:ring-offset-zinc-950 w-4 h-4 cursor-pointer"
                              />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <span className="font-semibold text-xs text-zinc-300 block truncate">
                                    {rule.description || `Redirect Rule #${idx + 1}`}
                                  </span>
                                  <span className="font-mono text-[10px] text-zinc-500 block break-all mt-1 bg-zinc-950 px-2 py-1 rounded border border-zinc-900">
                                    If: {rule.expression}
                                  </span>
                                  <span className="text-[10px] text-zinc-400 block mt-1">
                                    Redirect to: <code className="text-orange-400 font-bold">{rule.action_parameters?.from_value?.target_url?.value}</code>
                                  </span>
                                </div>
                                
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    onClick={() => handleRedirectReorder(rule.id, 'up')}
                                    disabled={idx === 0}
                                    className="p-1.5 text-zinc-500 hover:text-zinc-300 disabled:opacity-30 disabled:hover:text-zinc-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                    title="Move up"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleRedirectReorder(rule.id, 'down')}
                                    disabled={idx === redirectRules.length - 1}
                                    className="p-1.5 text-zinc-500 hover:text-zinc-300 disabled:opacity-30 disabled:hover:text-zinc-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                    title="Move down"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => {
                                      setEditingRedirect(rule);
                                      setRedirectExpr(rule.expression);
                                      setRedirectDesc(rule.description || '');
                                      setRedirectTargetUrl(rule.action_parameters?.from_value?.target_url?.value || '');
                                      setRedirectStatusCode(rule.action_parameters?.from_value?.status_code || 301);
                                      setRedirectPreserveQuery(rule.action_parameters?.from_value?.preserve_query_string !== false);
                                      setRedirectModalOpen(true);
                                    }}
                                    className="p-1.5 text-zinc-500 hover:text-zinc-300 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                    title="Edit rule"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleRedirectDelete(rule.id)}
                                    className="p-1.5 text-zinc-500 hover:text-rose-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer"
                                    title="Delete rule"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              
                              <div className="flex items-center justify-between text-[10px] border-t border-zinc-900/50 pt-2 mt-2.5 text-zinc-500">
                                <span className="flex items-center gap-1 font-semibold text-orange-500">
                                  <span>Type: HTTP {rule.action_parameters?.from_value?.status_code || 301}</span>
                                  {rule.action_parameters?.from_value?.preserve_query_string && <span>(Preserves Query)</span>}
                                </span>
                                
                                <span>{rule.enabled ? 'Active' : 'Disabled'}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* IP Access Rules Panel */}
              <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-5">
                <div className="flex justify-between items-start gap-4">
                  <div>
                    <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-orange-500" />
                      <span>IP Access Rules (Tường lửa IP)</span>
                    </h3>
                    <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                      Quickly block, challenge, or bypass specific IP addresses, CIDR blocks, or countries.
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-2 shrink-0">
                    {ipAccessRules.length > 0 && (
                      <button
                        onClick={() => {
                          if (selectedIpAccessRuleIds.length === ipAccessRules.length) {
                            setSelectedIpAccessRuleIds([]);
                          } else {
                            setSelectedIpAccessRuleIds(ipAccessRules.map((r) => r.id).filter(Boolean));
                          }
                        }}
                        className="bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                      >
                        {selectedIpAccessRuleIds.length === ipAccessRules.length ? 'Deselect All' : 'Select All'}
                      </button>
                    )}

                    {selectedIpAccessRuleIds.length > 0 && (
                      <button
                        onClick={() => handleIpAccessRuleBulkDelete(selectedIpAccessRuleIds)}
                        className="flex items-center gap-1 bg-rose-950/35 border border-rose-900 hover:bg-rose-900/40 hover:border-rose-700 text-rose-200 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer animate-fade-in"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        <span>Delete ({selectedIpAccessRuleIds.length})</span>
                      </button>
                    )}

                    <button
                      onClick={handleScanAndBlockNow}
                      disabled={autoBlockScanning}
                      className="flex items-center gap-1 px-3 py-1.5 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                      title="Scan Top IPs against abnormal traffic thresholds immediately"
                    >
                      <Zap className={`w-3.5 h-3.5 ${autoBlockScanning ? 'animate-spin' : ''}`} />
                      <span>{autoBlockScanning ? 'Scanning...' : 'Quét ngay'}</span>
                    </button>

                    <button
                      onClick={() => setAutoBlockModalOpen(true)}
                      className="flex items-center gap-1 px-3 py-1.5 bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                      title="Configure Auto Anti-Scraper & Anti-Bot Protection"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-orange-400" />
                      <span>Auto-Block</span>
                    </button>

                    <button
                      onClick={() => {
                        setIpAccessValue('');
                        setIpAccessNotes('');
                        setIpAccessMode('block');
                        setIpAccessTarget('ip');
                        setIpAccessModalOpen(true);
                      }}
                      className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 hover:border-orange-500/30 text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-orange-500" />
                      <span>Add IP Rule</span>
                    </button>
                  </div>
                </div>

                {ipAccessRulesLoading ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-zinc-500 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                    <span>Loading IP Access Rules...</span>
                  </div>
                ) : ipAccessError ? (
                  <div className="p-4 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-xl flex items-start gap-2.5">
                    <Lock className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="flex flex-col gap-0.5">
                      <span className="font-bold text-xs">API Scope Required</span>
                      <span className="text-[10px] text-amber-400 leading-normal">
                        To manage IP Access Rules, your Cloudflare API token needs the <b>Zone:Firewall Services:Edit</b> or <b>Zone:WAF:Edit</b> permission.
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {ipAccessRules.length === 0 ? (
                      <div className="py-12 border border-dashed border-zinc-800 rounded-xl text-center text-xs text-zinc-650">
                        No custom IP Access Rules configured in this zone.
                      </div>
                    ) : (
                      ipAccessRules.map((rule, idx) => (
                        <div 
                          key={rule.id || idx}
                          className="p-4 rounded-xl border bg-zinc-950/40 border-zinc-850 flex flex-col gap-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={selectedIpAccessRuleIds.includes(rule.id)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedIpAccessRuleIds((prev) => [...prev, rule.id]);
                                  } else {
                                    setSelectedIpAccessRuleIds((prev) => prev.filter((id) => id !== rule.id));
                                  }
                                }}
                                className="w-4 h-4 rounded border-zinc-800 bg-zinc-950 text-orange-500 focus:ring-0 focus:ring-offset-0 cursor-pointer shrink-0"
                              />

                              <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                                  rule.mode === 'block'
                                    ? 'bg-rose-500/10 border-rose-500/20 text-rose-400'
                                    : rule.mode === 'challenge' || rule.mode === 'js_challenge'
                                    ? 'bg-amber-500/10 border-amber-500/20 text-amber-500'
                                    : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                                }`}>
                                  {rule.mode.replace('_', ' ')}
                                </span>
                                {rule.notes?.includes('[Auto-Block]') && (
                                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border bg-orange-500/10 border-orange-500/30 text-orange-400 flex items-center gap-1">
                                    <Zap className="w-2.5 h-2.5" />
                                    <span>Auto-Block</span>
                                  </span>
                                )}
                                <span className="font-mono text-xs font-bold text-zinc-200">
                                  {rule.configuration?.value}
                                </span>
                                <span className="text-[10px] text-zinc-500 font-semibold font-mono">
                                  ({rule.configuration?.target})
                                </span>
                              </div>
                              
                              {rule.notes && (
                                <p className="text-[11px] text-zinc-400 mt-2 italic bg-zinc-950 px-2 py-1 rounded border border-zinc-900 inline-block">
                                  Note: {rule.notes}
                                </p>
                              )}
                            </div>
                          </div>
                          
                          <button
                              onClick={() => handleIpRuleDelete(rule.id)}
                              className="p-1.5 text-zinc-500 hover:text-rose-500 rounded hover:bg-zinc-900 transition-colors cursor-pointer shrink-0"
                              title="Delete rule"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* RAW API JSON DEBUG SECTION */}
              <div className="lg:col-span-2 bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-4">
                <div>
                  <h4 className="font-bold text-sm text-zinc-350 flex items-center gap-2">
                    <Code className="w-4 h-4 text-orange-500" />
                    <span>Cloudflare Rulesets API Debugger</span>
                  </h4>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Raw JSON responses returned from Cloudflare rulesets API endpoints.
                  </p>
                </div>

                <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-850 font-mono text-[11px] overflow-x-auto text-zinc-350 max-h-[350px] overflow-y-auto leading-relaxed">
                  <pre>{rawRulesetsData ? JSON.stringify(rawRulesetsData, null, 2) : '// No API data loaded yet. Please wait or refresh.'}</pre>
                </div>
              </div>
            </div>
          )}

          {/* TAB: SSL/TLS */}
          {activeTab === 'ssl' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in">
              {sslSettingsError ? (
                <div className="lg:col-span-3 p-5 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-xl flex items-start gap-3 animate-fade-in">
                  <Lock className="w-5 h-5 mt-0.5 shrink-0" />
                  <div className="flex flex-col gap-0.5">
                    <span className="font-bold text-sm">Authentication / API Scope Required</span>
                    <span className="text-xs text-amber-400 leading-normal">
                      To view and manage SSL/TLS, Always Use HTTPS, and HSTS configurations, your Cloudflare API token needs the <b>Zone:Zone Settings:Edit</b> permission.
                    </span>
                  </div>
                </div>
              ) : (
                <>
              {/* SSL Encryption Mode selector */}
              <div className="lg:col-span-2 bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6">
                <div>
                  <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-orange-500" />
                    <span>SSL/TLS Encryption Mode</span>
                  </h3>
                  <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                    Control how Cloudflare encrypts traffic between visitors, Cloudflare edge, and your origin server.
                  </p>
                </div>

                {sslSettingsLoading ? (
                  <div className="py-16 flex items-center justify-center gap-2 text-zinc-500 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                    <span>Fetching SSL settings...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      { id: 'off', label: 'Off', desc: 'No encryption (HTTP only). Visitor to Cloudflare is HTTP, and Cloudflare to Origin is HTTP.' },
                      { id: 'flexible', label: 'Flexible', desc: 'Encrypts visitor traffic to Cloudflare. Connections to origin are over unencrypted HTTP.' },
                      { id: 'full', label: 'Full', desc: 'Encrypts traffic end-to-end. Allows self-signed SSL certificate on the origin server.' },
                      { id: 'strict', label: 'Full (Strict)', desc: 'Encrypts traffic end-to-end. Requires a valid, trusted SSL certificate on the origin.' },
                    ].map((mode) => (
                      <button
                        key={mode.id}
                        onClick={() => handleUpdateSetting('ssl', mode.id)}
                        className={`p-5 rounded-xl border text-left flex flex-col gap-2 transition-all cursor-pointer ${
                          sslSetting === mode.id
                            ? 'bg-orange-500/10 border-orange-500 shadow-md shadow-orange-500/5'
                            : 'bg-zinc-950/40 border-zinc-850 hover:border-zinc-750'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm text-zinc-200">{mode.label}</span>
                          <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                            sslSetting === mode.id ? 'border-orange-500 bg-orange-500' : 'border-zinc-700'
                          }`}>
                            {sslSetting === mode.id && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </span>
                        </div>
                        <span className="text-[11px] text-zinc-400 leading-normal">{mode.desc}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Always Use HTTPS & HSTS Settings Card */}
              <div className="lg:col-span-1 flex flex-col gap-6">
                {/* Always Use HTTPS Card */}
                <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6">
                  <div>
                    <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-orange-500" />
                      <span>Always Use HTTPS</span>
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      Automatically redirect all unencrypted HTTP requests to HTTPS.
                    </p>
                  </div>

                  <div className="flex items-center justify-between bg-zinc-950/50 p-5 rounded-2xl border border-zinc-850">
                    <span className="text-sm font-semibold text-zinc-300">HTTPS Redirects</span>
                    <button
                      disabled={sslSettingsLoading}
                      onClick={() => handleUpdateSetting('always_use_https', alwaysUseHttps === 'on' ? 'off' : 'on')}
                      className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        alwaysUseHttps === 'on'
                          ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                          : 'bg-zinc-850 border border-zinc-800 text-zinc-400'
                      }`}
                    >
                      {alwaysUseHttps === 'on' ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                </div>

                {/* HSTS settings card */}
                <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6">
                  <div>
                    <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-orange-500" />
                      <span>HSTS (HTTP Strict Transport Security)</span>
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      Enforce strict HTTPS compliance for visitors' browsers.
                    </p>
                  </div>

                  <div className="flex flex-col gap-4 bg-zinc-950/50 p-5 rounded-2xl border border-zinc-850 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zinc-350">HSTS Enabled</span>
                      <button
                        disabled={sslSettingsLoading}
                        onClick={() => {
                          const val = {
                            strict_transport_security: {
                              enabled: !hstsEnabled,
                              max_age: hstsMaxAge || 86400,
                              include_subdomains: hstsSubdomains,
                              preload: hstsPreload,
                              nosniff: hstsNoSniff,
                            }
                          };
                          handleUpdateSetting('security_header', val);
                        }}
                        className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          hstsEnabled
                            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                            : 'bg-zinc-850 border-zinc-800 text-zinc-400'
                        }`}
                      >
                        {hstsEnabled ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {hstsEnabled && (
                      <div className="flex flex-col gap-3 border-t border-zinc-900/50 pt-3 mt-1 text-[11px] text-zinc-400">
                        <div className="flex items-center justify-between">
                          <span>Include Subdomains</span>
                          <input
                            type="checkbox"
                            checked={hstsSubdomains}
                            disabled={sslSettingsLoading}
                            onChange={(e) => {
                              const val = {
                                strict_transport_security: {
                                  enabled: hstsEnabled,
                                  max_age: hstsMaxAge,
                                  include_subdomains: e.target.checked,
                                  preload: hstsPreload,
                                  nosniff: hstsNoSniff,
                                }
                              };
                              handleUpdateSetting('security_header', val);
                            }}
                            className="rounded border-zinc-800 bg-zinc-950 text-orange-500 focus:ring-orange-500 w-4 h-4 cursor-pointer"
                          />
                        </div>

                        <div className="flex items-center justify-between">
                          <span>Preload Mode</span>
                          <input
                            type="checkbox"
                            checked={hstsPreload}
                            disabled={sslSettingsLoading}
                            onChange={(e) => {
                              const val = {
                                strict_transport_security: {
                                  enabled: hstsEnabled,
                                  max_age: hstsMaxAge,
                                  include_subdomains: hstsSubdomains,
                                  preload: e.target.checked,
                                  nosniff: hstsNoSniff,
                                }
                              };
                              handleUpdateSetting('security_header', val);
                            }}
                            className="rounded border-zinc-800 bg-zinc-950 text-orange-500 focus:ring-orange-500 w-4 h-4 cursor-pointer"
                          />
                        </div>

                        <div className="flex items-center justify-between">
                          <span>NoSniff Header</span>
                          <input
                            type="checkbox"
                            checked={hstsNoSniff}
                            disabled={sslSettingsLoading}
                            onChange={(e) => {
                              const val = {
                                strict_transport_security: {
                                  enabled: hstsEnabled,
                                  max_age: hstsMaxAge,
                                  include_subdomains: hstsSubdomains,
                                  preload: hstsPreload,
                                  nosniff: e.target.checked,
                                }
                              };
                              handleUpdateSetting('security_header', val);
                            }}
                            className="rounded border-zinc-800 bg-zinc-950 text-orange-500 focus:ring-orange-500 w-4 h-4 cursor-pointer"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
            </div>
          )}

          {/* TAB: WORKERS ROUTING */}
          {activeTab === 'workers' && (
            <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col gap-6 animate-fade-in">
              <div className="flex justify-between items-start gap-4">
                <div>
                  <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                    <Zap className="w-4 h-4 text-orange-500" />
                    <span>Workers Routes</span>
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                    Map url route patterns to specific cloudflare workers scripts running on your account.
                  </p>
                </div>
                
                <button
                  onClick={() => {
                    setWorkerPattern('');
                    setWorkerScript('');
                    setWorkerModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 hover:border-orange-500/30 text-zinc-300 font-semibold px-4 py-2 rounded-xl text-xs transition-all cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Route</span>
                </button>
              </div>

              {workerRoutesLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-zinc-500 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                  <span>Loading worker routes...</span>
                </div>
              ) : workerError ? (
                <div className="p-5 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-xl flex items-start gap-3">
                  <Lock className="w-5 h-5 mt-0.5 shrink-0" />
                  <div className="flex flex-col gap-0.5">
                    <span className="font-bold text-sm">Authentication / API Scope Required</span>
                    <span className="text-xs text-amber-400 leading-normal">
                      To manage Workers Routes, your Cloudflare API token needs the <b>Account:Workers Scripts:Edit</b> and <b>Zone:Workers Routes:Edit</b> permissions.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {workerRoutes.length === 0 ? (
                    <div className="py-12 border border-dashed border-zinc-800 rounded-xl text-center text-xs text-zinc-650">
                      No Worker Routes mapped in this zone.
                    </div>
                  ) : (
                    workerRoutes.map((route, idx) => (
                      <div 
                        key={route.id || idx}
                        className="p-4 rounded-xl border bg-zinc-950/40 border-zinc-850 flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <span className="font-mono text-xs font-bold text-zinc-200 break-all bg-zinc-950/80 px-2.5 py-1 rounded border border-zinc-900 self-start">
                            {route.pattern}
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 mt-1.5 px-0.5">
                            <Zap className="w-3 h-3 text-orange-500 fill-orange-500/10" />
                            <span>Script: <code className="text-zinc-400 font-bold">{route.script || '(None)'}</code></span>
                          </div>
                        </div>

                        <button
                          onClick={() => handleWorkerDelete(route.id)}
                          className="p-2 text-zinc-400 hover:text-rose-500 hover:bg-zinc-900 rounded-lg transition-colors cursor-pointer shrink-0"
                          title="Delete route"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: ANALYTICS & SECURITY */}
          {activeTab === 'analytics' && (
            <div className="flex flex-col gap-6 animate-fade-in">
              {/* Security & Under Attack Mode Control Banner */}
              <div className="bg-zinc-900/50 border border-zinc-850 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6 overflow-hidden relative">
                <div className="absolute right-0 top-0 translate-x-1/4 -translate-y-1/4 w-48 h-48 bg-orange-500/5 rounded-full blur-3xl pointer-events-none" />
                
                <div className="flex items-start gap-4 flex-1">
                  <div className={`p-3 rounded-xl border shrink-0 ${
                    securityLevel === 'under_attack'
                      ? 'bg-rose-500/10 border-rose-500/20 text-rose-500'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}>
                    <Shield className="w-6 h-6 animate-pulse" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-zinc-200">Under Attack Mode</h3>
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                        securityLevel === 'under_attack'
                          ? 'bg-rose-500/10 border-rose-500/20 text-rose-400 animate-pulse'
                          : 'bg-zinc-850 border-zinc-800 text-zinc-500'
                      }`}>
                        {securityLevel === 'under_attack' ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 max-w-xl leading-relaxed">
                      Enable this if your site is facing a DDoS attack. Cloudflare will perform JS challenges and security checks on all visitors to filter out malicious requests.
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center justify-end">
                  <button
                    onClick={handleToggleUnderAttack}
                    disabled={securityLevelLoading}
                    className={`w-full sm:w-auto px-6 py-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      securityLevel === 'under_attack'
                        ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-lg shadow-rose-500/15'
                        : 'bg-orange-500 hover:bg-orange-600 text-white shadow-lg shadow-orange-500/15'
                    }`}
                  >
                    {securityLevelLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : securityLevel === 'under_attack' ? (
                      <Unlock className="w-4 h-4" />
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                    <span>{securityLevel === 'under_attack' ? 'Disable Under Attack Mode' : 'Enable Under Attack Mode'}</span>
                  </button>
                </div>
              </div>

              {/* Analytics Dashboard Header with filter */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/40 p-4 border border-zinc-850 rounded-2xl">
                <div>
                  <h4 className="font-bold text-zinc-200 text-sm">Domain Analytics & Metrics</h4>
                  <p className="text-[10px] text-zinc-500">Live data directly from Cloudflare network</p>
                </div>
                
                {/* Time Range Selector Filter */}
                <div className="flex gap-1">
                  {[
                    { id: '30m', label: '30 Min', key: 'm1' as const },
                    { id: '24h', label: '24 Hours', key: 'h1' as const },
                    { id: '7d', label: '7 Days', key: 'd1' as const },
                    { id: '30d', label: '30 Days', key: 'd1' as const },
                  ].map((range) => {
                    const isSupported = supportedRanges[range.key];
                    return (
                      <button
                        key={range.id}
                        disabled={!isSupported}
                        onClick={() => setTimeRange(range.id)}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all flex items-center gap-1 ${
                          !isSupported
                            ? 'bg-zinc-950/40 text-zinc-600 border-zinc-900/60 cursor-not-allowed opacity-50'
                            : timeRange === range.id
                            ? 'bg-orange-500 text-white border-orange-500 shadow-md shadow-orange-500/10 cursor-pointer'
                            : 'bg-zinc-950 text-zinc-400 border-zinc-850 hover:text-zinc-200 cursor-pointer'
                        }`}
                        title={!isSupported ? 'Not supported by your Cloudflare plan' : ''}
                      >
                        {!isSupported && <Lock className="w-2.5 h-2.5" />}
                        <span>{range.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Traffic Filter Bar & Add Filter Popover */}
              <div className="flex flex-col gap-3 bg-zinc-900/60 p-4 border border-zinc-850 rounded-2xl relative">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setAddFilterModalOpen(!addFilterModalOpen)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-blue-500/10 transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add filter</span>
                    </button>

                    {trafficFilters.length > 0 && (
                      <button
                        onClick={handleClearAllFilters}
                        className="text-xs text-zinc-500 hover:text-zinc-300 font-medium transition-colors cursor-pointer"
                      >
                        Clear all
                      </button>
                    )}
                  </div>

                  <span className="text-[11px] text-zinc-500 font-mono">
                    {trafficFilters.length > 0
                      ? `${trafficFilters.length} active filter${trafficFilters.length > 1 ? 's' : ''}`
                      : 'No traffic filters applied'}
                  </span>
                </div>

                {/* Filter Pills Tag Bar */}
                {trafficFilters.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-850/60">
                    {trafficFilters.map((filter) => {
                      const fieldLabel =
                        FILTER_FIELD_OPTIONS.find((f) => f.id === filter.field)?.label || filter.field;
                      const opLabel =
                        FILTER_OPERATOR_OPTIONS.find((op) => op.id === filter.operator)?.label || filter.operator;

                      return (
                        <div
                          key={filter.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-xs shadow-sm transition-all hover:border-zinc-700"
                        >
                          <span className="font-semibold text-blue-400">{fieldLabel}</span>
                          <span className="text-zinc-400 text-[11px]">{opLabel}</span>
                          <span className="font-mono text-zinc-200 bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800 text-[11px]">
                            {filter.value}
                          </span>
                          <button
                            onClick={() => handleRemoveFilter(filter.id)}
                            className="ml-1 text-zinc-500 hover:text-rose-400 p-0.5 rounded-full transition-colors cursor-pointer"
                            title="Remove filter"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Filter Popover Card */}
                {addFilterModalOpen && (
                  <div className="mt-2 bg-zinc-950 border border-zinc-800 rounded-xl p-4 shadow-2xl flex flex-col gap-3 max-w-xl animate-in fade-in zoom-in-95 duration-150 relative z-20">
                    <div className="flex justify-between items-center pb-2 border-b border-zinc-850">
                      <span className="text-xs font-bold text-zinc-200">New filter</span>
                      <button
                        onClick={() => {
                          setAddFilterModalOpen(false);
                          setDraftValue('');
                        }}
                        className="text-zinc-500 hover:text-zinc-300 p-0.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      {/* Field Selector */}
                      <select
                        value={draftField}
                        onChange={(e) => {
                          setDraftField(e.target.value);
                          setDraftValue('');
                        }}
                        className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 font-medium cursor-pointer"
                      >
                        {FILTER_FIELD_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>

                      {/* Operator Selector */}
                      <select
                        value={draftOperator}
                        onChange={(e) => setDraftOperator(e.target.value)}
                        className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 font-medium cursor-pointer"
                      >
                        {FILTER_OPERATOR_OPTIONS.filter((op) =>
                          draftField !== 'path' ? op.id !== 'starts_with' : true
                        ).map((op) => (
                          <option key={op.id} value={op.id}>
                            {op.label}
                          </option>
                        ))}
                      </select>

                      {/* Value Input */}
                      {draftField === 'ipVersion' ? (
                        <select
                          value={draftValue || '4'}
                          onChange={(e) => setDraftValue(e.target.value)}
                          className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 font-medium flex-1 min-w-[140px] cursor-pointer"
                        >
                          <option value="4">IPv4</option>
                          <option value="6">IPv6</option>
                        </select>
                      ) : draftField === 'method' ? (
                        <select
                          value={draftValue || 'GET'}
                          onChange={(e) => setDraftValue(e.target.value)}
                          className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 font-medium flex-1 min-w-[140px] cursor-pointer"
                        >
                          <option value="GET">GET</option>
                          <option value="POST">POST</option>
                          <option value="PUT">PUT</option>
                          <option value="DELETE">DELETE</option>
                          <option value="HEAD">HEAD</option>
                          <option value="OPTIONS">OPTIONS</option>
                          <option value="PATCH">PATCH</option>
                        </select>
                      ) : draftField === 'protocol' ? (
                        <select
                          value={draftValue || 'HTTP/2'}
                          onChange={(e) => setDraftValue(e.target.value)}
                          className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 font-medium flex-1 min-w-[140px] cursor-pointer"
                        >
                          <option value="HTTP/1.1">HTTP/1.1</option>
                          <option value="HTTP/2">HTTP/2</option>
                          <option value="HTTP/3">HTTP/3</option>
                        </select>
                      ) : (
                        <input
                          type="text"
                          placeholder={
                            draftField === 'clientIP'
                              ? 'e.g. 192.168.1.1'
                              : draftField === 'host'
                              ? 'e.g. example.com'
                              : draftField === 'path'
                              ? 'e.g. /api/users'
                              : draftField === 'country'
                              ? 'e.g. US, VN'
                              : draftField === 'statusCode'
                              ? 'e.g. 200, 404, 500'
                              : 'Enter filter value...'
                          }
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleAddFilterSubmit();
                          }}
                          className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 font-medium flex-1 min-w-[140px]"
                        />
                      )}
                    </div>

                    <div className="flex justify-end items-center gap-2 pt-2 border-t border-zinc-850">
                      <button
                        type="button"
                        onClick={() => {
                          setAddFilterModalOpen(false);
                          setDraftValue('');
                        }}
                        className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-750 text-zinc-300 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleAddFilterSubmit}
                        className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-sm transition-all cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Analytics Dashboard Content */}
              {analyticsLoading ? (
                <div className="py-32 flex flex-col items-center justify-center gap-3 text-zinc-500 bg-zinc-900/10 border border-zinc-850 rounded-2xl">
                  <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
                  <span className="text-sm">Retrieving traffic analytics from Cloudflare...</span>
                </div>
              ) : analyticsError ? (
                <div className="flex flex-col items-center justify-center gap-4 bg-zinc-900/40 border border-zinc-850 p-8 rounded-2xl text-center">
                  <AlertCircle className="w-10 h-10 text-rose-500" />
                  <div className="flex flex-col gap-1 max-w-md">
                    <span className="font-bold text-sm text-zinc-200">Unable to load traffic analytics</span>
                    <span className="text-xs text-zinc-500 leading-relaxed">
                      {analyticsError.includes('Analytics Read') || analyticsError.includes('scope') || analyticsError.includes('permission')
                        ? 'Your Cloudflare API token lacks "Analytics Read" permission. Go to Cloudflare Dashboard to update token permissions.'
                        : `Error: ${analyticsError}`}
                    </span>
                  </div>
                  <button 
                    onClick={() => fetchAnalytics(timeRange)}
                    className="mt-2 bg-zinc-950 border border-zinc-800 hover:border-zinc-750 text-zinc-350 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all"
                  >
                    Retry Loading
                  </button>
                </div>
              ) : analyticsData ? (
                <div className="flex flex-col gap-6">
                  {/* Summary Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Total Requests Card */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-2xl flex flex-col gap-1.5 relative overflow-hidden">
                      <div className="absolute right-0 bottom-0 translate-x-1/4 translate-y-1/4 w-16 h-16 bg-blue-500/5 rounded-full blur-xl" />
                      <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Total Traffic ({timeRange})</span>
                      <span className="text-2xl font-black text-zinc-100 tracking-tight">
                        {analyticsData.summary.totalRequests.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-zinc-500 font-medium">Requests</span>
                    </div>

                    {/* Cache Hit Ratio Card */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-2xl flex flex-col gap-1.5 relative overflow-hidden">
                      <div className="absolute right-0 bottom-0 translate-x-1/4 translate-y-1/4 w-16 h-16 bg-emerald-500/5 rounded-full blur-xl" />
                      <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Cache Hit Ratio</span>
                      <span className="text-2xl font-black text-emerald-400 tracking-tight">
                        {analyticsData.summary.requestCacheRatio}%
                      </span>
                      <span className="text-[10px] text-zinc-500 font-medium">
                        {analyticsData.summary.bytesCacheRatio}% (bandwidth cache)
                      </span>
                    </div>

                    {/* Total Bandwidth Card */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-2xl flex flex-col gap-1.5 relative overflow-hidden">
                      <div className="absolute right-0 bottom-0 translate-x-1/4 translate-y-1/4 w-16 h-16 bg-orange-500/5 rounded-full blur-xl" />
                      <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Bandwidth ({timeRange})</span>
                      <span className="text-2xl font-black text-zinc-100 tracking-tight">
                        {(() => {
                          const bytes = analyticsData.summary.totalBytes;
                          if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
                          if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
                          return `${(bytes / 1024).toFixed(2)} KB`;
                        })()}
                      </span>
                      <span className="text-[10px] text-zinc-500 font-medium">
                        {(() => {
                          const cached = analyticsData.summary.totalCachedBytes;
                          if (cached >= 1024 * 1024 * 1024) return `${(cached / (1024 * 1024 * 1024)).toFixed(2)} GB saved`;
                          if (cached >= 1024 * 1024) return `${(cached / (1024 * 1024)).toFixed(2)} MB saved`;
                          return `${(cached / 1024).toFixed(2)} KB saved`;
                        })()}
                      </span>
                    </div>

                    {/* Threats blocked Card */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-2xl flex flex-col gap-1.5 relative overflow-hidden">
                      <div className="absolute right-0 bottom-0 translate-x-1/4 translate-y-1/4 w-16 h-16 bg-rose-500/5 rounded-full blur-xl" />
                      <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Threats Blocked ({timeRange})</span>
                      <span className={`text-2xl font-black tracking-tight ${
                        analyticsData.summary.totalThreats > 0 ? 'text-rose-500' : 'text-zinc-400'
                      }`}>
                        {analyticsData.summary.totalThreats.toLocaleString()}
                      </span>
                      <span className="text-[10px] text-zinc-500 font-medium">Security events</span>
                    </div>
                  </div>

                  {/* SVG Charts section */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* SVG Requests Line Chart */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-2xl flex flex-col gap-5">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div>
                          <h4 className="font-bold text-sm text-zinc-300">Requests ({timeRange === '30m' ? 'Last 30 Mins' : timeRange === '24h' ? 'Last 24 Hours' : timeRange === '7d' ? 'Last 7 Days' : 'Last 30 Days'})</h4>
                          <p className="text-[10px] text-zinc-500 mt-0.5">Total requests vs cached requests</p>
                        </div>
                        
                        <div className="flex items-center gap-4 text-xs font-mono shrink-0">
                          <div className="flex flex-col items-end">
                            <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">Total</span>
                            <span className="font-bold text-zinc-200">{analyticsData.summary.totalRequests.toLocaleString()}</span>
                          </div>
                          <div className="flex flex-col items-end border-l border-zinc-850 pl-3">
                            <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">Cached</span>
                            <span className="font-bold text-emerald-400">
                              {(analyticsData.summary.totalCachedRequests ?? 0).toLocaleString()}
                            </span>
                          </div>
                          <div className="flex flex-col items-end border-l border-zinc-850 pl-3">
                            <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">Ratio</span>
                            <span className="font-bold text-blue-400">{analyticsData.summary.requestCacheRatio}%</span>
                          </div>
                        </div>
                      </div>

                      {analyticsData.history.length === 0 ? (
                        <div className="h-[200px] flex items-center justify-center text-xs text-zinc-650 border border-dashed border-zinc-850 rounded-xl">
                          No history data available for requests
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          <div className="w-full h-[220px]">
                            {(() => {
                              const history = analyticsData.history;
                              const maxVal = Math.max(...history.map((h: any) => h.requests), 10);
                              
                              const chartW = 500;
                              const chartH = 200;
                              const padL = 40;
                              const padR = 10;
                              const padT = 20;
                              const padB = 20;
                              
                              const graphW = chartW - padL - padR;
                              const graphH = chartH - padT - padB;
                              
                              const getX = (index: number) => padL + (index / (history.length - 1)) * graphW;
                              const getY = (val: number) => padT + graphH - (val / maxVal) * graphH;
                              
                              const totalPoints = history.map((h: any, i: number) => `${getX(i)},${getY(h.requests)}`).join(' ');
                              const cachedPoints = history.map((h: any, i: number) => `${getX(i)},${getY(h.cachedRequests)}`).join(' ');
                              
                              const totalArea = `${getX(0)},${padT + graphH} ${totalPoints} ${getX(history.length - 1)},${padT + graphH}`;
                              const cachedArea = `${getX(0)},${padT + graphH} ${cachedPoints} ${getX(history.length - 1)},${padT + graphH}`;

                              // 5 Grid lines
                              const gridLines = [];
                              for (let i = 0; i <= 4; i++) {
                                const y = padT + (i / 4) * graphH;
                                const val = maxVal - (i / 4) * maxVal;
                                gridLines.push({ y, val: Math.round(val) });
                              }

                              const formatRequestsLabel = (val: number) => {
                                if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
                                if (val >= 1000) return `${(val / 1000).toFixed(0)}K`;
                                return val.toString();
                              };

                              const formatLabel = (dtStr: string) => {
                                if (!dtStr) return '';
                                const dt = new Date(dtStr);
                                if (timeRange === '30m' || timeRange === '24h') {
                                  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                                }
                                return dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
                              };

                              // Key Periods for label plotting (6 labels max)
                              const labelInterval = Math.max(1, Math.floor(history.length / 5));

                              return (
                                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-full overflow-visible font-mono text-[9px] fill-zinc-400">
                                  <defs>
                                    <linearGradient id="totalGrad" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.25"/>
                                      <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0"/>
                                    </linearGradient>
                                    <linearGradient id="cachedGrad" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.25"/>
                                      <stop offset="100%" stopColor="#10b981" stopOpacity="0.0"/>
                                    </linearGradient>
                                  </defs>
                                  
                                  {/* Grid Lines and Labels */}
                                  {gridLines.map((line, idx) => (
                                    <g key={idx}>
                                      <text x={padL - 10} y={line.y + 3} textAnchor="end">{formatRequestsLabel(line.val)}</text>
                                      <line x1={padL} y1={line.y} x2={chartW - padR} y2={line.y} stroke="#27272a" strokeWidth="1" strokeDasharray="3,3" />
                                    </g>
                                  ))}

                                  {/* Time Labels */}
                                  {history.filter((_: any, i: number) => i % labelInterval === 0 || i === history.length - 1).map((h: any, idx: number, filtered: any[]) => {
                                    // Find original index
                                    const origIdx = history.findIndex((item: any) => item.datetime === h.datetime);
                                    if (origIdx === -1) return null;
                                    return (
                                      <text key={idx} x={getX(origIdx)} y={chartH - 2} textAnchor="middle">{formatLabel(h.datetime)}</text>
                                    );
                                  })}

                                  {/* Areas */}
                                  <polygon points={totalArea} fill="url(#totalGrad)" />
                                  <polygon points={cachedArea} fill="url(#cachedGrad)" />

                                  {/* Lines */}
                                  <polyline points={totalPoints} fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" />
                                  <polyline points={cachedPoints} fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" />
                                </svg>
                              );
                            })()}
                          </div>
                          <div className="flex justify-center gap-4 text-[10px] font-semibold">
                            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0"/>Total Traffic</span>
                            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"/>Cached Traffic</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* SVG Bandwidth Line Chart */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-6 rounded-2xl flex flex-col gap-5">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div>
                          <h4 className="font-bold text-sm text-zinc-300">Bandwidth ({timeRange === '30m' ? 'Last 30 Mins' : timeRange === '24h' ? 'Last 24 Hours' : timeRange === '7d' ? 'Last 7 Days' : 'Last 30 Days'})</h4>
                          <p className="text-[10px] text-zinc-500 mt-0.5">Total data served vs cached data</p>
                        </div>
                        
                        <div className="flex items-center gap-4 text-xs font-mono shrink-0">
                          <div className="flex flex-col items-end">
                            <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">Total</span>
                            <span className="font-bold text-zinc-200">
                              {(() => {
                                const bytes = analyticsData.summary.totalBytes;
                                if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
                                if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
                                return `${(bytes / 1024).toFixed(2)} KB`;
                              })()}
                            </span>
                          </div>
                          <div className="flex flex-col items-end border-l border-zinc-850 pl-3">
                            <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">Saved</span>
                            <span className="font-bold text-emerald-400">
                              {(() => {
                                const cached = analyticsData.summary.totalCachedBytes;
                                if (cached >= 1024 * 1024 * 1024) return `${(cached / (1024 * 1024 * 1024)).toFixed(2)} GB`;
                                if (cached >= 1024 * 1024) return `${(cached / (1024 * 1024)).toFixed(2)} MB`;
                                return `${(cached / 1024).toFixed(2)} KB`;
                              })()}
                            </span>
                          </div>
                          <div className="flex flex-col items-end border-l border-zinc-850 pl-3">
                            <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">Ratio</span>
                            <span className="font-bold text-blue-400">{analyticsData.summary.bytesCacheRatio}%</span>
                          </div>
                        </div>
                      </div>

                      {analyticsData.history.length === 0 ? (
                        <div className="h-[200px] flex items-center justify-center text-xs text-zinc-650 border border-dashed border-zinc-850 rounded-xl">
                          No history data available for bandwidth
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          <div className="w-full h-[220px]">
                            {(() => {
                              const history = analyticsData.history;
                              const maxVal = Math.max(...history.map((h: any) => h.bytes), 1024 * 1024);
                              
                              const chartW = 500;
                              const chartH = 200;
                              const padL = 45;
                              const padR = 10;
                              const padT = 20;
                              const padB = 20;
                              
                              const graphW = chartW - padL - padR;
                              const graphH = chartH - padT - padB;
                              
                              const getX = (index: number) => padL + (index / (history.length - 1)) * graphW;
                              const getY = (val: number) => padT + graphH - (val / maxVal) * graphH;
                              
                              const totalPoints = history.map((h: any, i: number) => `${getX(i)},${getY(h.bytes)}`).join(' ');
                              const cachedPoints = history.map((h: any, i: number) => `${getX(i)},${getY(h.cachedBytes)}`).join(' ');
                              
                              const totalArea = `${getX(0)},${padT + graphH} ${totalPoints} ${getX(history.length - 1)},${padT + graphH}`;
                              const cachedArea = `${getX(0)},${padT + graphH} ${cachedPoints} ${getX(history.length - 1)},${padT + graphH}`;

                              // Helper to format bytes for chart labels
                              const formatBytesLabel = (bytes: number) => {
                                if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)}G`;
                                if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
                                if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)}K`;
                                return `${bytes}B`;
                              };

                              const formatLabel = (dtStr: string) => {
                                if (!dtStr) return '';
                                const dt = new Date(dtStr);
                                if (timeRange === '30m' || timeRange === '24h') {
                                  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                                }
                                return dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
                              };

                              // Key Periods for label plotting (6 labels max)
                              const labelInterval = Math.max(1, Math.floor(history.length / 5));

                              // 5 Grid lines
                              const gridLines = [];
                              for (let i = 0; i <= 4; i++) {
                                const y = padT + (i / 4) * graphH;
                                const val = maxVal - (i / 4) * maxVal;
                                gridLines.push({ y, val });
                              }

                              return (
                                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-full overflow-visible font-mono text-[9px] fill-zinc-400">
                                  <defs>
                                    <linearGradient id="totalBytesGrad" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.25"/>
                                      <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0"/>
                                    </linearGradient>
                                    <linearGradient id="cachedBytesGrad" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.25"/>
                                      <stop offset="100%" stopColor="#10b981" stopOpacity="0.0"/>
                                    </linearGradient>
                                  </defs>
                                  
                                  {/* Grid Lines and Labels */}
                                  {gridLines.map((line, idx) => (
                                    <g key={idx}>
                                      <text x={padL - 10} y={line.y + 3} textAnchor="end">{formatBytesLabel(line.val)}</text>
                                      <line x1={padL} y1={line.y} x2={chartW - padR} y2={line.y} stroke="#27272a" strokeWidth="1" strokeDasharray="3,3" />
                                    </g>
                                  ))}

                                  {/* Time Labels */}
                                  {history.filter((_: any, i: number) => i % labelInterval === 0 || i === history.length - 1).map((h: any, idx: number) => {
                                    const origIdx = history.findIndex((item: any) => item.datetime === h.datetime);
                                    if (origIdx === -1) return null;
                                    return (
                                      <text key={idx} x={getX(origIdx)} y={chartH - 2} textAnchor="middle">{formatLabel(h.datetime)}</text>
                                    );
                                  })}

                                  {/* Areas */}
                                  <polygon points={totalArea} fill="url(#totalBytesGrad)" />
                                  <polygon points={cachedArea} fill="url(#cachedBytesGrad)" />

                                  {/* Lines */}
                                  <polyline points={totalPoints} fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" />
                                  <polyline points={cachedPoints} fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" />
                                </svg>
                              );
                            })()}
                          </div>
                          <div className="flex justify-center gap-4 text-[10px] font-semibold">
                            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0"/>Total Bandwidth</span>
                            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"/>Cached Bandwidth</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Top Traffic Breakdowns Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-2">
                    {/* Top Source IPs Card */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-2xl flex flex-col gap-4">
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Server className="w-4 h-4 text-blue-400" />
                            <h4 className="font-bold text-xs text-zinc-300 uppercase tracking-wider">Top Source IPs</h4>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                                autoBlockSettings.enabled
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                  : 'bg-zinc-800/50 text-zinc-500 border-zinc-800'
                              }`}
                            >
                              {autoBlockSettings.enabled ? '🟢 Auto-Protect On' : '⚪ Off'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={handleScanAndBlockNow}
                              disabled={autoBlockScanning}
                              className="flex items-center gap-1 px-2 py-1 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 rounded-lg text-[10px] font-semibold transition-all cursor-pointer disabled:opacity-50"
                              title="Scan Top IPs against abnormal traffic thresholds immediately"
                            >
                              <Zap className={`w-3 h-3 ${autoBlockScanning ? 'animate-spin' : ''}`} />
                              <span>{autoBlockScanning ? 'Scanning...' : 'Quét ngay'}</span>
                            </button>

                            <button
                              onClick={() => setAutoBlockModalOpen(true)}
                              className="flex items-center gap-1 px-2 py-1 bg-zinc-800/70 hover:bg-zinc-750 text-zinc-300 border border-zinc-700/60 rounded-lg text-[10px] font-semibold transition-all cursor-pointer"
                              title="Configure Auto Anti-Scraper & Anti-Bot Protection"
                            >
                              <ShieldAlert className="w-3 h-3 text-orange-400" />
                              <span>Setting</span>
                            </button>
                          </div>
                        </div>

                        {autoBlockMsg && (
                          <div className="px-2.5 py-1 bg-orange-500/10 border border-orange-500/20 rounded-lg text-[11px] text-orange-300 font-medium">
                            {autoBlockMsg}
                          </div>
                        )}
                      </div>

                      {analyticsData.topBreakdowns?.clientIPs?.length > 0 ? (
                        <div className="flex flex-col gap-2.5">
                          {(() => {
                            const maxReqs = Math.max(...analyticsData.topBreakdowns.clientIPs.map((i: any) => i.requests), 1);
                            return analyticsData.topBreakdowns.clientIPs.map((item: any, idx: number) => {
                              const pct = Math.min(100, Math.round((item.requests / maxReqs) * 100));
                              const isFiltered = trafficFilters.some(f => f.field === 'clientIP' && f.value === item.name);
                              return (
                                <div key={idx} className="flex flex-col gap-1 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-zinc-200 truncate" title={item.name}>{item.name}</span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="font-mono text-zinc-400 text-[11px]">{item.requests.toLocaleString()}</span>
                                      <button
                                        onClick={() => handleQuickFilter('clientIP', item.name)}
                                        disabled={isFiltered}
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border transition-all cursor-pointer ${
                                          isFiltered
                                            ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-blue-400 hover:border-blue-500/50'
                                        }`}
                                        title={isFiltered ? 'Filter active' : 'Filter by this IP'}
                                      >
                                        {isFiltered ? 'Filtered' : '+ Filter'}
                                      </button>
                                    </div>
                                  </div>
                                  <div className="w-full h-1.5 bg-zinc-950 rounded-full overflow-hidden border border-zinc-850">
                                    <div className="h-full bg-blue-500/80 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      ) : (
                        <div className="py-8 flex items-center justify-center text-xs text-zinc-600 border border-dashed border-zinc-850 rounded-xl">
                          No IP breakdown data available
                        </div>
                      )}
                    </div>

                    {/* Top Request Paths Card */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-2xl flex flex-col gap-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Code className="w-4 h-4 text-emerald-400" />
                          <h4 className="font-bold text-xs text-zinc-300 uppercase tracking-wider">Top Request Paths</h4>
                        </div>
                        <span className="text-[10px] text-zinc-500 font-mono">Requests</span>
                      </div>

                      {analyticsData.topBreakdowns?.paths?.length > 0 ? (
                        <div className="flex flex-col gap-2.5">
                          {(() => {
                            const maxReqs = Math.max(...analyticsData.topBreakdowns.paths.map((i: any) => i.requests), 1);
                            return analyticsData.topBreakdowns.paths.map((item: any, idx: number) => {
                              const pct = Math.min(100, Math.round((item.requests / maxReqs) * 100));
                              const isFiltered = trafficFilters.some(f => f.field === 'path' && f.value === item.name);
                              return (
                                <div key={idx} className="flex flex-col gap-1 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-zinc-200 truncate max-w-[170px]" title={item.name}>{item.name}</span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="font-mono text-zinc-400 text-[11px]">{item.requests.toLocaleString()}</span>
                                      <button
                                        onClick={() => handleQuickFilter('path', item.name)}
                                        disabled={isFiltered}
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border transition-all cursor-pointer ${
                                          isFiltered
                                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-emerald-400 hover:border-emerald-500/50'
                                        }`}
                                        title={isFiltered ? 'Filter active' : 'Filter by this path'}
                                      >
                                        {isFiltered ? 'Filtered' : '+ Filter'}
                                      </button>
                                    </div>
                                  </div>
                                  <div className="w-full h-1.5 bg-zinc-950 rounded-full overflow-hidden border border-zinc-850">
                                    <div className="h-full bg-emerald-500/80 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      ) : (
                        <div className="py-8 flex items-center justify-center text-xs text-zinc-600 border border-dashed border-zinc-850 rounded-xl">
                          No path breakdown data available
                        </div>
                      )}
                    </div>

                    {/* Top Countries Card */}
                    <div className="bg-zinc-900/40 border border-zinc-850 p-5 rounded-2xl flex flex-col gap-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-orange-400" />
                          <h4 className="font-bold text-xs text-zinc-300 uppercase tracking-wider">Top Countries</h4>
                        </div>
                        <span className="text-[10px] text-zinc-500 font-mono">Requests</span>
                      </div>

                      {analyticsData.topBreakdowns?.countries?.length > 0 ? (
                        <div className="flex flex-col gap-2.5">
                          {(() => {
                            const maxReqs = Math.max(...analyticsData.topBreakdowns.countries.map((i: any) => i.requests), 1);
                            return analyticsData.topBreakdowns.countries.map((item: any, idx: number) => {
                              const pct = Math.min(100, Math.round((item.requests / maxReqs) * 100));
                              const isFiltered = trafficFilters.some(f => f.field === 'country' && f.value === item.name);
                              return (
                                <div key={idx} className="flex flex-col gap-1 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-zinc-200 uppercase tracking-wide">{item.name}</span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="font-mono text-zinc-400 text-[11px]">{item.requests.toLocaleString()}</span>
                                      <button
                                        onClick={() => handleQuickFilter('country', item.name)}
                                        disabled={isFiltered}
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border transition-all cursor-pointer ${
                                          isFiltered
                                            ? 'bg-orange-500/10 text-orange-400 border-orange-500/30'
                                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-orange-400 hover:border-orange-500/50'
                                        }`}
                                        title={isFiltered ? 'Filter active' : 'Filter by this country'}
                                      >
                                        {isFiltered ? 'Filtered' : '+ Filter'}
                                      </button>
                                    </div>
                                  </div>
                                  <div className="w-full h-1.5 bg-zinc-950 rounded-full overflow-hidden border border-zinc-850">
                                    <div className="h-full bg-orange-500/80 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      ) : (
                        <div className="py-8 flex items-center justify-center text-xs text-zinc-600 border border-dashed border-zinc-850 rounded-xl">
                          No country breakdown data available
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>

    {/* DNS ADD/EDIT MODAL */}
      {dnsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-lg p-6 relative shadow-2xl animate-fade-in flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-200">
                {editingDns ? 'Edit DNS Record' : 'Add DNS Record'}
              </h3>
              <button onClick={() => setDnsModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDnsSubmit} className="flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Type</label>
                  <select
                    value={dnsType}
                    onChange={(e) => setDnsType(e.target.value)}
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none"
                  >
                    {['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'NS', 'SRV', 'CAA'].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-400">Name (e.g. @, subdomain)</label>
                  <input
                    type="text"
                    placeholder="example.com or sub"
                    value={dnsName}
                    onChange={(e) => setDnsName(e.target.value)}
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">IPv4/Target Content</label>
                <input
                  type="text"
                  placeholder="192.0.2.1 or target-value"
                  value={dnsContent}
                  onChange={(e) => setDnsContent(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 w-full focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4 items-center">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-400">TTL</label>
                  <select
                    value={dnsTtl}
                    onChange={(e) => setDnsTtl(Number(e.target.value))}
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value={1}>Automatic</option>
                    <option value={60}>1 min</option>
                    <option value={120}>2 mins</option>
                    <option value={300}>5 mins</option>
                    <option value={600}>10 mins</option>
                    <option value={3600}>1 hour</option>
                    <option value={86400}>1 day</option>
                  </select>
                </div>

                {/* Proxy orange cloud Toggle */}
                {['A', 'AAAA', 'CNAME'].includes(dnsType) && (
                  <div className="flex items-center gap-3 mt-4">
                    <button
                      type="button"
                      onClick={() => setDnsProxied(!dnsProxied)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        dnsProxied ? 'bg-orange-500' : 'bg-zinc-700'
                      }`}
                    >
                      <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        dnsProxied ? 'translate-x-5' : 'translate-x-0'
                      }`} />
                    </button>
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-zinc-300">Proxy status</span>
                      <span className="text-[10px] text-zinc-500">
                        {dnsProxied ? 'Proxied (Cache & WAF Active)' : 'DNS Only'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 mt-4 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setDnsModalOpen(false)}
                  className="px-4 py-2 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={dnsActionLoading}
                  className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {dnsActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingDns ? 'Update Record' : 'Save Record'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RULE ADD/EDIT MODAL */}
      {ruleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-xl p-6 relative shadow-2xl animate-fade-in flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-200">
                {editingRule ? 'Edit Custom Rule' : 'Create Custom Rule'}
              </h3>
              <button onClick={() => setRuleModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRuleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 font-bold">Rule Description</label>
                <input
                  type="text"
                  placeholder="e.g. Cache stylesheet static files"
                  value={ruleDesc}
                  onChange={(e) => setRuleDesc(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 font-bold">Rule Expression (Cloudflare syntax)</label>
                  <span className="text-[10px] text-zinc-500">e.g. http.request.uri.path contains &quot;/static&quot;</span>
                </div>
                <textarea
                  rows={3}
                  placeholder="(http.request.uri.path.extension in {&quot;css&quot; &quot;js&quot;})"
                  value={ruleExpr}
                  onChange={(e) => setRuleExpr(e.target.value)}
                  className={`w-full bg-zinc-950 border p-3 rounded-xl text-xs font-mono focus:outline-none transition-colors ${
                    ruleValidationError 
                      ? 'border-rose-500 focus:border-rose-500 text-rose-300' 
                      : 'border-zinc-800 focus:border-orange-500 text-zinc-200'
                  }`}
                />
                {ruleValidationError && (
                  <span className="text-[10px] text-rose-450 flex items-center gap-1 mt-1 font-semibold animate-pulse">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{ruleValidationError}</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                {rulePhase === 'http_request_cache_settings' ? (
                  <div className="flex items-center gap-3 mt-4">
                    <button
                      type="button"
                      onClick={() => setRuleCacheAction(!ruleCacheAction)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        ruleCacheAction ? 'bg-orange-500' : 'bg-zinc-700'
                      }`}
                    >
                      <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        ruleCacheAction ? 'translate-x-5' : 'translate-x-0'
                      }`} />
                    </button>
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-zinc-300">Cache Eligible</span>
                      <span className="text-[10px] text-zinc-500">
                        {ruleCacheAction ? 'Forces Caching' : 'Bypasses Cloudflare Cache'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-zinc-400 font-bold">Action</label>
                    <select
                      value={ruleAction}
                      onChange={(e) => setRuleAction(e.target.value)}
                      className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none"
                    >
                      <option value="block">Block</option>
                      <option value="challenge">Interactive Challenge (CAPTCHA)</option>
                      <option value="js_challenge">JS Challenge</option>
                      <option value="allow">Allow</option>
                      <option value="log">Log</option>
                      <option value="skip">Bypass / Skip (Skip remaining rules)</option>
                    </select>
                  </div>
                )}

                <div className="flex items-center gap-3 mt-4">
                  <button
                    type="button"
                    onClick={() => setRuleEnabled(!ruleEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      ruleEnabled ? 'bg-orange-500' : 'bg-zinc-700'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      ruleEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-zinc-300">Enable Rule</span>
                    <span className="text-[10px] text-zinc-500">
                      Active immediately upon deploy
                    </span>
                  </div>
                </div>
              </div>

              {rulePhase === 'http_request_cache_settings' && ruleCacheAction && (
                <div className="flex flex-col gap-4 p-4 bg-zinc-950/40 border border-zinc-850 rounded-xl animate-fade-in text-xs mt-2">
                  {/* Edge Cache TTL block */}
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zinc-300">Edge Cache TTL</span>
                      <select
                        value={ruleTtlMode}
                        onChange={(e) => setRuleTtlMode(e.target.value as 'respect_origin' | 'override_origin')}
                        className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-1.5 text-xs text-zinc-205 focus:outline-none"
                      >
                        <option value="respect_origin">Respect Origin Headers</option>
                        <option value="override_origin">Override Cache TTL (Custom)</option>
                      </select>
                    </div>

                    {ruleTtlMode === 'override_origin' && (
                      <div className="flex gap-4 items-center animate-fade-in">
                        <div className="flex flex-col gap-1 flex-1">
                          <label className="text-[10px] text-zinc-500 font-bold">Edge TTL (seconds)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder="e.g. 14400 (4 hours)"
                            value={ruleTtl}
                            onChange={(e) => setRuleTtl(Number(e.target.value))}
                            className="w-full bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none font-mono"
                            required
                          />
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-4 shrink-0 font-bold self-center">
                          {(() => {
                            const sec = Number(ruleTtl);
                            if (isNaN(sec) || sec <= 0) return '';
                            if (sec < 60) return `(${sec}s)`;
                            if (sec < 3600) return `(${(sec / 60).toFixed(1)}m)`;
                            if (sec < 86400) return `(${(sec / 3600).toFixed(1)}h)`;
                            return `(${(sec / 86400).toFixed(1)}d)`;
                          })()}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-zinc-850/60 my-1" />

                  {/* Browser Cache TTL block */}
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zinc-300">Browser Cache TTL</span>
                      <select
                        value={ruleBrowserTtlMode}
                        onChange={(e) => setRuleBrowserTtlMode(e.target.value as 'respect_origin' | 'override_origin')}
                        className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-1.5 text-xs text-zinc-205 focus:outline-none"
                      >
                        <option value="respect_origin">Respect Origin Headers</option>
                        <option value="override_origin">Override Browser Cache TTL (Custom)</option>
                      </select>
                    </div>

                    {ruleBrowserTtlMode === 'override_origin' && (
                      <div className="flex gap-4 items-center animate-fade-in animate-fade-in mt-1">
                        <div className="flex flex-col gap-1 flex-1">
                          <label className="text-[10px] text-zinc-500 font-bold">Browser TTL (seconds)</label>
                          <input
                            type="number"
                            min={0}
                            placeholder="e.g. 14400 (4 hours)"
                            value={ruleBrowserTtl}
                            onChange={(e) => setRuleBrowserTtl(Number(e.target.value))}
                            className="w-full bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none font-mono"
                            required
                          />
                        </div>
                        <div className="text-[10px] text-zinc-500 mt-4 shrink-0 font-bold self-center">
                          {(() => {
                            const sec = Number(ruleBrowserTtl);
                            if (isNaN(sec) || sec <= 0) return '';
                            if (sec < 60) return `(${sec}s)`;
                            if (sec < 3600) return `(${(sec / 60).toFixed(1)}m)`;
                            if (sec < 86400) return `(${(sec / 3600).toFixed(1)}h)`;
                            return `(${(sec / 86400).toFixed(1)}d)`;
                          })()}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-zinc-850/60 my-1" />

                  {/* Status Code TTL block */}
                  <div className="flex flex-col gap-3">
                    <span className="font-semibold text-zinc-300">Status Code TTL Overrides</span>
                    
                    {/* List of existing overrides */}
                    {ruleStatusCodeTtls.length > 0 && (
                      <div className="flex flex-col gap-2 bg-zinc-950/25 p-3 rounded-xl border border-zinc-850">
                        {ruleStatusCodeTtls.map((item, idx) => (
                          <div key={idx} className="flex justify-between items-center text-xs">
                            <span className="text-zinc-400 font-semibold">
                              Status: <span className="text-orange-500 font-mono">
                                {item.to === undefined || item.to === null
                                  ? `>= ${item.from}`
                                  : item.from === item.to
                                    ? item.from
                                    : `${item.from}-${item.to}`}
                              </span>
                            </span>
                            <div className="flex items-center gap-3">
                              <span className="text-zinc-300 font-mono">
                                TTL: {item.value}s 
                                {(() => {
                                  if (item.value < 60) return ` (${item.value}s)`;
                                  if (item.value < 3600) return ` (${(item.value / 60).toFixed(0)}m)`;
                                  if (item.value < 86400) return ` (${(item.value / 3600).toFixed(0)}h)`;
                                  return ` (${(item.value / 86400).toFixed(0)}d)`;
                                })()}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setRuleStatusCodeTtls(prev => prev.filter((_, i) => i !== idx));
                                }}
                                className="text-rose-500 hover:text-rose-455 font-semibold cursor-pointer text-[10px]"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Inline form to add status code TTL */}
                    <div className="flex items-end gap-3 bg-zinc-950/30 p-3 rounded-xl border border-zinc-850/60">
                      <div className="flex-1 flex flex-col gap-1">
                        <label className="text-[10px] text-zinc-500 font-bold">Status Code or Range</label>
                        <input
                          type="text"
                          placeholder="e.g. 200, 301-302, >=201"
                          value={newStatusRange}
                          onChange={(e) => setNewStatusRange(e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none"
                        />
                      </div>
                      <div className="flex-1 flex flex-col gap-1">
                        <label className="text-[10px] text-zinc-500 font-bold">TTL (seconds)</label>
                        <input
                          type="number"
                          placeholder="e.g. 3600"
                          value={newStatusTtl}
                          onChange={(e) => setNewStatusTtl(e.target.value)}
                          min={0}
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none font-mono"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const rangeStr = newStatusRange.trim();
                          const ttlVal = Number(newStatusTtl.trim());
                          if (!rangeStr || isNaN(ttlVal) || ttlVal < 0) return;
                          
                          let from = 200;
                          let to: number | undefined = 200;
                          if (rangeStr.startsWith('>=') || rangeStr.startsWith('>')) {
                            const numStr = rangeStr.replace(/[>=]/g, '').trim();
                            from = Number(numStr);
                            to = undefined;
                          } else if (rangeStr.endsWith('+') || rangeStr.endsWith('-')) {
                            const numStr = rangeStr.slice(0, -1).trim();
                            from = Number(numStr);
                            to = undefined;
                          } else if (rangeStr.includes('-')) {
                            const parts = rangeStr.split('-');
                            from = Number(parts[0].trim());
                            to = Number(parts[1].trim());
                          } else {
                            from = Number(rangeStr);
                            to = from;
                          }

                          if (isNaN(from) || (to !== undefined && isNaN(to)) || from <= 0 || (to !== undefined && to <= 0)) {
                            alert('Invalid status code range format');
                            return;
                          }

                          setRuleStatusCodeTtls(prev => [...prev, { from, to, value: ttlVal }]);
                          setNewStatusRange('');
                          setNewStatusTtl('');
                        }}
                        className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs px-3 py-1.5 rounded-xl transition-colors cursor-pointer h-[32px] flex items-center justify-center font-sans shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 mt-4 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setRuleModalOpen(false)}
                  className="px-4 py-2 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={ruleActionLoading}
                  className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {ruleActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingRule ? 'Deploy Updates' : 'Deploy Rule'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CLONE RULE MODAL */}
      {cloneModalOpen && ruleToClone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-2xl p-6 relative shadow-2xl animate-fade-in flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                <Copy className="w-4 h-4 text-orange-500" />
                <span>Clone Rule to Multiple Domains</span>
              </h3>
              <button onClick={() => setCloneModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Source Rule info summary */}
            <div className="p-4 bg-zinc-950/60 border border-zinc-850 rounded-xl flex flex-col gap-1.5 text-xs text-zinc-400">
              <span className="font-bold text-zinc-300">Rule to Clone:</span>
              <span className="font-semibold text-orange-500">{ruleToClone.description || 'Unnamed Rule'}</span>
              <code className="font-mono text-[10px] text-zinc-500 bg-zinc-950 px-2 py-1 rounded border border-zinc-900 break-all mt-1">
                {ruleToClone.expression}
              </code>
            </div>

            {/* Filter / Search target domains */}
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 text-xs">🔍</span>
                <input
                  type="text"
                  placeholder="Filter domains..."
                  value={cloneSearchText}
                  onChange={(e) => setCloneSearchText(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-850 pl-8 pr-4 py-2 rounded-xl text-xs focus:outline-none focus:border-orange-500 transition-colors"
                />
              </div>

              {/* Selection helpers */}
              <div className="flex gap-2 shrink-0 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const filteredZones = allZones.filter((z) => 
                      z.id !== zoneId && 
                      z.permissions?.includes('rules') &&
                      z.name.toLowerCase().includes(cloneSearchText.toLowerCase())
                    );
                    setSelectedZoneIdsToClone(filteredZones.map(z => z.id));
                  }}
                  className="bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                >
                  Select All Matches
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedZoneIdsToClone([])}
                  className="bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-300 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer"
                >
                  Deselect All
                </button>
              </div>
            </div>

            {/* List of target zones */}
            <div className="flex flex-col gap-2.5 max-h-[350px] overflow-y-auto pr-1 border border-zinc-850 rounded-xl p-4 bg-zinc-950/40 min-h-[150px]">
              {(() => {
                const targetZones = allZones.filter((z) => z.id !== zoneId);
                const filtered = targetZones.filter((z) => 
                  z.name.toLowerCase().includes(cloneSearchText.toLowerCase())
                );

                if (filtered.length === 0) {
                  return (
                    <div className="flex-1 flex items-center justify-center py-8 text-xs text-zinc-650">
                      No other domains match the search query.
                    </div>
                  );
                }

                return filtered.map((z) => {
                  const hasRulesPermission = z.permissions?.includes('rules');
                  const isChecked = selectedZoneIdsToClone.includes(z.id);
                  const status = cloneStatus[z.id];

                  return (
                    <label
                      key={z.id}
                      className={`flex items-center justify-between p-3 rounded-xl border transition-colors ${
                        !hasRulesPermission
                          ? 'bg-zinc-950/20 border-zinc-900 opacity-40 cursor-not-allowed'
                          : isChecked
                          ? 'bg-orange-500/5 border-orange-500/20 cursor-pointer'
                          : 'bg-zinc-905 border-zinc-850/80 cursor-pointer hover:bg-zinc-800/10'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!hasRulesPermission || cloneLoading}
                          onChange={() => {
                            if (isChecked) {
                              setSelectedZoneIdsToClone((prev) => prev.filter((id) => id !== z.id));
                            } else {
                              setSelectedZoneIdsToClone((prev) => [...prev, z.id]);
                            }
                          }}
                          className="accent-orange-500 cursor-pointer disabled:cursor-not-allowed"
                        />
                        <div className="min-w-0 text-xs">
                          <span className="font-bold text-zinc-300 block truncate">{z.name}</span>
                          <span className="text-[10px] text-zinc-550 block font-mono">ID: {z.id}</span>
                        </div>
                      </div>

                      {/* Status / Permission Info */}
                      <div className="shrink-0 flex items-center gap-2">
                        {!hasRulesPermission ? (
                          <span className="text-[9px] font-bold text-rose-500 bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            <span>No Rules Permission</span>
                          </span>
                        ) : status === 'pending' ? (
                          <span className="text-[9px] font-bold text-zinc-500 bg-zinc-800 border border-zinc-700 px-2 py-0.5 rounded-full">
                            Pending
                          </span>
                        ) : status === 'loading' ? (
                          <span className="text-[9px] font-bold text-orange-400 bg-orange-500/10 border border-orange-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Applying...</span>
                          </span>
                        ) : status === 'success' ? (
                          <span className="text-[9px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" />
                            <span>Applied</span>
                          </span>
                        ) : status ? (
                          <span 
                            className="text-[9px] font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 rounded-full cursor-help flex items-center gap-1"
                            title={status}
                          >
                            <AlertCircle className="w-3 h-3" />
                            <span>Failed</span>
                          </span>
                        ) : null}
                      </div>
                    </label>
                  );
                });
              })()}
            </div>

            {/* Actions footer */}
            <div className="flex justify-end gap-3 border-t border-zinc-800 pt-4">
              <button
                type="button"
                onClick={() => setCloneModalOpen(false)}
                disabled={cloneLoading}
                className="px-4 py-2 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCloneSubmit}
                disabled={cloneLoading || selectedZoneIdsToClone.length === 0}
                className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
              >
                {cloneLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Clone to Selected ({selectedZoneIdsToClone.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COPY RULES MODAL */}
      {copyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-2xl p-6 relative shadow-2xl animate-fade-in flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-200 flex items-center gap-2">
                <Copy className="w-4 h-4 text-orange-500" />
                <span>Copy Rules From Another Domain</span>
              </h3>
              <button onClick={() => setCopyModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Select Source Token */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">Source API Token</label>
                <select
                  value={copySourceToken}
                  onChange={(e) => handleTokenChangeForCopy(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none"
                >
                  <option value="all">All Tokens</option>
                  {tokens.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} {t.is_active ? '(Active)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Select Source Domain */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">Source Domain</label>
                <select
                  value={copySourceZoneId}
                  onChange={(e) => handleDomainChangeForCopy(e.target.value)}
                  disabled={copySourceZones.length === 0}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2.5 text-xs text-zinc-200 focus:outline-none disabled:opacity-50"
                >
                  {(() => {
                    const filtered = copySourceToken === 'all'
                      ? copySourceZones
                      : copySourceZones.filter((z: any) => z.tokenId === copySourceToken);
                    
                    if (filtered.length === 0) {
                      return <option value="">No other domains found</option>;
                    }
                    return filtered.map((z: any) => (
                      <option key={z.id} value={z.id}>
                        {z.name} ({z.tokenLabel})
                      </option>
                    ));
                  })()}
                </select>
              </div>
            </div>

            {/* Rules Listing with Checkboxes */}
            <div className="flex flex-col gap-3 min-h-[200px] border border-zinc-850 rounded-xl p-4 bg-zinc-950/40">
              <span className="text-xs font-bold text-zinc-350">Available Rules to Copy</span>
              
              {copySourceRulesLoading ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 py-12 text-zinc-500">
                  <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
                  <span className="text-xs">Fetching source rules...</span>
                </div>
              ) : !copySourceZoneId ? (
                <div className="flex-1 flex items-center justify-center py-12 text-xs text-zinc-650">
                  Select a source domain above.
                </div>
              ) : copySourceRules.cache.length === 0 && copySourceRules.security.length === 0 ? (
                <div className="flex-1 flex items-center justify-center py-12 text-xs text-zinc-650">
                  No rules found on the selected domain.
                </div>
              ) : (
                <div className="flex flex-col gap-4 max-h-[350px] overflow-y-auto pr-1">
                  {/* Cache Rules section */}
                  {copySourceRules.cache.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Cache Rules ({copySourceRules.cache.length})</span>
                      <div className="flex flex-col gap-2">
                        {copySourceRules.cache.map((rule) => {
                          const isChecked = selectedRulesToCopy.includes(rule.id);
                          return (
                            <label 
                              key={rule.id} 
                              className={`flex items-start gap-3 p-3 rounded-xl border border-zinc-850/80 cursor-pointer transition-colors hover:bg-zinc-800/10 ${
                                isChecked ? 'bg-orange-500/5 border-orange-500/20' : 'bg-zinc-900/20'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  setSelectedRulesToCopy((prev) => 
                                    isChecked ? prev.filter((id) => id !== rule.id) : [...prev, rule.id]
                                  );
                                }}
                                className="mt-1 accent-orange-500 cursor-pointer"
                              />
                              <div className="flex-1 min-w-0 text-xs">
                                <span className="font-bold text-zinc-300 block truncate">{rule.description || 'Unnamed Cache Rule'}</span>
                                <code className="text-[10px] text-zinc-500 block break-all font-mono mt-1 bg-zinc-950 px-2 py-0.5 rounded border border-zinc-900">
                                  {rule.expression}
                                </code>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Security Rules section */}
                  {copySourceRules.security.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Security Rules ({copySourceRules.security.length})</span>
                      <div className="flex flex-col gap-2">
                        {copySourceRules.security.map((rule) => {
                          const isChecked = selectedRulesToCopy.includes(rule.id);
                          return (
                            <label 
                              key={rule.id} 
                              className={`flex items-start gap-3 p-3 rounded-xl border border-zinc-850/80 cursor-pointer transition-colors hover:bg-zinc-800/10 ${
                                isChecked ? 'bg-orange-500/5 border-orange-500/20' : 'bg-zinc-900/20'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  setSelectedRulesToCopy((prev) => 
                                    isChecked ? prev.filter((id) => id !== rule.id) : [...prev, rule.id]
                                  );
                                }}
                                className="mt-1 accent-orange-500 cursor-pointer"
                              />
                              <div className="flex-1 min-w-0 text-xs">
                                <span className="font-bold text-zinc-300 block truncate">{rule.description || 'Unnamed WAF Rule'}</span>
                                <code className="text-[10px] text-zinc-500 block break-all font-mono mt-1 bg-zinc-950 px-2 py-0.5 rounded border border-zinc-900">
                                  {rule.expression}
                                </code>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-zinc-800 pt-4">
              <button
                type="button"
                onClick={() => setCopyModalOpen(false)}
                className="px-4 py-2 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCopyRules}
                disabled={copyActionLoading || selectedRulesToCopy.length === 0}
                className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
              >
                {copyActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Import Selected ({selectedRulesToCopy.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REDIRECT RULE MODAL */}
      {redirectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-xl p-6 relative shadow-2xl animate-fade-in flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-200">
                {editingRedirect ? 'Edit Redirect Rule' : 'Create Redirect Rule'}
              </h3>
              <button onClick={() => setRedirectModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRedirectSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 font-bold">Rule Description</label>
                <input
                  type="text"
                  placeholder="e.g. Redirect old blog to new blog"
                  value={redirectDesc}
                  onChange={(e) => setRedirectDesc(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400 font-bold">When incoming requests match (Expression)</label>
                  <span className="text-[10px] text-zinc-500">e.g. http.request.uri.path contains &quot;/old-blog&quot;</span>
                </div>
                <textarea
                  rows={3}
                  placeholder="(http.request.uri.path eq &quot;/old-path&quot;)"
                  value={redirectExpr}
                  onChange={(e) => setRedirectExpr(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-orange-500 text-zinc-200 p-3 rounded-xl text-xs font-mono focus:outline-none"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 font-bold">Target URL</label>
                <input
                  type="text"
                  placeholder="e.g. https://example.com/new-path"
                  value={redirectTargetUrl}
                  onChange={(e) => setRedirectTargetUrl(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-400 font-bold">Status Code</label>
                  <select
                    value={redirectStatusCode}
                    onChange={(e) => setRedirectStatusCode(Number(e.target.value))}
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value={301}>301 Moved Permanently</option>
                    <option value={302}>302 Found (Temporary)</option>
                    <option value={307}>307 Temporary Redirect</option>
                    <option value={308}>308 Permanent Redirect</option>
                  </select>
                </div>

                <div className="flex items-center gap-3 mt-4">
                  <button
                    type="button"
                    onClick={() => setRedirectPreserveQuery(!redirectPreserveQuery)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      redirectPreserveQuery ? 'bg-orange-500' : 'bg-zinc-700'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      redirectPreserveQuery ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-zinc-350 font-sans">Preserve Query</span>
                    <span className="text-[10px] text-zinc-550">
                      Forward query string to target URL
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-4 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setRedirectModalOpen(false)}
                  className="px-4 py-2 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={redirectActionLoading}
                  className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {redirectActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingRedirect ? 'Deploy Updates' : 'Deploy Rule'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WORKER ROUTE MODAL */}
      {workerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-lg p-6 relative shadow-2xl animate-fade-in flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-200">
                Add Worker Route
              </h3>
              <button onClick={() => setWorkerModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleWorkerSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 font-bold">Route Pattern</label>
                <input
                  type="text"
                  placeholder="e.g. example.com/api/* or *example.com/images/*"
                  value={workerPattern}
                  onChange={(e) => setWorkerPattern(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 focus:outline-none font-mono"
                  required
                />
                <span className="text-[10px] text-zinc-500">Specify wildcards to match paths or domains.</span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 font-bold">Worker Script Name</label>
                <input
                  type="text"
                  placeholder="e.g. my-api-worker"
                  value={workerScript}
                  onChange={(e) => setWorkerScript(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 focus:outline-none"
                />
                <span className="text-[10px] text-zinc-500">The name of the Worker script to trigger for this route. Use blank/none to bypass.</span>
              </div>

              <div className="flex justify-end gap-3 mt-4 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setWorkerModalOpen(false)}
                  className="px-4 py-2 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={workerActionLoading}
                  className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {workerActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Route</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IP ACCESS RULE MODAL */}
      {ipAccessModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-lg p-6 relative shadow-2xl animate-fade-in flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-200">
                Add IP Access Rule
              </h3>
              <button onClick={() => setIpAccessModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleIpRuleSubmit} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-400 font-bold">Rule Action</label>
                  <select
                    value={ipAccessMode}
                    onChange={(e) => setIpAccessMode(e.target.value)}
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value="block">Block</option>
                    <option value="challenge">Interactive Challenge (CAPTCHA)</option>
                    <option value="js_challenge">JS Challenge</option>
                    <option value="whitelist">Bypass (Whitelist)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-400 font-bold">Match Target</label>
                  <select
                    value={ipAccessTarget}
                    onChange={(e) => setIpAccessTarget(e.target.value)}
                    className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value="ip">IP Address</option>
                    <option value="ip_range">IP Range (CIDR)</option>
                    <option value="asn">AS Number (ASN)</option>
                    <option value="country">Country</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 font-bold">Target Value</label>
                <input
                  type="text"
                  placeholder={
                    ipAccessTarget === 'ip'
                      ? 'e.g. 192.0.2.1'
                      : ipAccessTarget === 'ip_range'
                      ? 'e.g. 192.0.2.0/24'
                      : ipAccessTarget === 'asn'
                      ? 'e.g. AS13335'
                      : 'e.g. US'
                  }
                  value={ipAccessValue}
                  onChange={(e) => setIpAccessValue(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 focus:outline-none font-mono"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400 font-bold">Notes / Description</label>
                <input
                  type="text"
                  placeholder="e.g. Block bad scraper bot or Whitelist office IP"
                  value={ipAccessNotes}
                  onChange={(e) => setIpAccessNotes(e.target.value)}
                  className="bg-zinc-950 border border-zinc-800 focus:border-orange-500 rounded-xl px-4 py-2 text-xs text-zinc-200 placeholder-zinc-650 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 mt-4 border-t border-zinc-800 pt-4">
                <button
                  type="button"
                  onClick={() => setIpAccessModalOpen(false)}
                  className="px-4 py-2 border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={ipAccessActionLoading}
                  className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {ipAccessActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Deploy Rule</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auto-Block Anti-Bot Settings & Audit Log Modal */}
      {autoBlockModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 w-full max-w-2xl rounded-2xl p-6 shadow-2xl flex flex-col gap-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-orange-500/10 border border-orange-500/20 rounded-xl text-orange-400">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-zinc-100">Auto Anti-Scraper & Anti-DDoS Bot Protection</h3>
                  <p className="text-xs text-zinc-400">Tự động kiểm tra Top IP truy cập bất thường và chèn vào Cloudflare Firewall Rules</p>
                </div>
              </div>
              <button
                onClick={() => setAutoBlockModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {autoBlockMsg && (
              <div className="px-3 py-2 bg-orange-500/10 border border-orange-500/20 rounded-xl text-xs text-orange-300 font-medium">
                {autoBlockMsg}
              </div>
            )}

            {/* Configuration Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-zinc-950/60 p-4 rounded-xl border border-zinc-850">
              {/* Toggle Switch */}
              <div className="col-span-full flex items-center justify-between pb-3 border-b border-zinc-850">
                <div>
                  <span className="text-xs font-bold text-zinc-200 block">Kích hoạt Tự động Bảo vệ</span>
                  <span className="text-[11px] text-zinc-500">Tự động quét ngầm và chặn IP vượt ngưỡng</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleSaveAutoBlockSettings({ enabled: autoBlockSettings.enabled ? 0 : 1 })}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                    autoBlockSettings.enabled ? 'bg-emerald-500' : 'bg-zinc-800'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      autoBlockSettings.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Action Mode */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">Hành động khi phát hiện (Action Mode)</label>
                <select
                  value={autoBlockSettings.action_mode}
                  onChange={(e: any) => setAutoBlockSettings(prev => ({ ...prev, action_mode: e.target.value }))}
                  className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-orange-500 cursor-pointer"
                >
                  <option value="block">Chặn trực tiếp (Block)</option>
                  <option value="managed_challenge">Managed Challenge (Khuyên dùng)</option>
                  <option value="js_challenge">JS Challenge</option>
                  <option value="challenge">Interactive Challenge (CAPTCHA)</option>
                </select>
              </div>

              {/* Time Window */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">Cửa sổ thời gian kiểm tra (Window)</label>
                <select
                  value={autoBlockSettings.window_minutes}
                  onChange={(e: any) => setAutoBlockSettings(prev => ({ ...prev, window_minutes: Number(e.target.value) }))}
                  className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-orange-500 cursor-pointer"
                >
                  <option value={1}>1 Phút gần nhất</option>
                  <option value={5}>5 Phút gần nhất</option>
                  <option value={15}>15 Phút gần nhất</option>
                  <option value={30}>30 Phút gần nhất</option>
                </select>
              </div>

              {/* Max Requests Threshold */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">Ngưỡng Request tối đa / IP (Requests Limit)</label>
                <input
                  type="number"
                  value={autoBlockSettings.max_requests}
                  onChange={(e) => setAutoBlockSettings(prev => ({ ...prev, max_requests: Number(e.target.value) }))}
                  placeholder="e.g. 200"
                  className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-orange-500 font-mono"
                />
                <span className="text-[10px] text-zinc-500">Đặt 0 nếu muốn tắt điều kiện số lượng request</span>
              </div>

              {/* Max Traffic Share % Threshold */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-zinc-400">Ngưỡng Tỷ lệ % lưu lượng / IP (Traffic Share %)</label>
                <input
                  type="number"
                  step="0.5"
                  value={autoBlockSettings.max_percent}
                  onChange={(e) => setAutoBlockSettings(prev => ({ ...prev, max_percent: Number(e.target.value) }))}
                  placeholder="e.g. 15.0"
                  className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-orange-500 font-mono"
                />
                <span className="text-[10px] text-zinc-500">Ví dụ: 15% tổng request của site trong window</span>
              </div>

              <div className="col-span-full flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleSaveAutoBlockSettings(autoBlockSettings)}
                  disabled={autoBlockLoading}
                  className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 text-xs font-semibold rounded-xl disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {autoBlockLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Lưu cấu hình Auto-Block</span>
                </button>
              </div>
            </div>

            {/* Auto-Block Audit Log Table */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider">Nhật ký Chặn tự động (Audit Log)</h4>
                <span className="text-[10px] text-zinc-500 font-mono">{autoBlockLogs.length} ghi nhận gần nhất</span>
              </div>

              {autoBlockLogs.length > 0 ? (
                <div className="border border-zinc-850 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-850 text-[11px]">
                      <tr>
                        <th className="px-3 py-2">Thời gian</th>
                        <th className="px-3 py-2">Địa chỉ IP</th>
                        <th className="px-3 py-2">Requests</th>
                        <th className="px-3 py-2">Tỷ lệ %</th>
                        <th className="px-3 py-2">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-850/60 text-zinc-300">
                      {autoBlockLogs.map((log: any) => (
                        <tr key={log.id} className="hover:bg-zinc-850/30 transition-colors">
                          <td className="px-3 py-2 text-[11px] text-zinc-400 whitespace-nowrap">{new Date(log.created_at).toLocaleString()}</td>
                          <td className="px-3 py-2 font-bold text-orange-400">{log.ip_address}</td>
                          <td className="px-3 py-2">{log.requests_count?.toLocaleString()}</td>
                          <td className="px-3 py-2 text-emerald-400">{log.traffic_percent ? `${log.traffic_percent.toFixed(1)}%` : '-'}</td>
                          <td className="px-3 py-2">
                            <span className="px-1.5 py-0.5 rounded text-[10px] uppercase font-bold bg-red-500/10 text-red-400 border border-red-500/20">
                              {log.action_taken}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-zinc-600 border border-dashed border-zinc-850 rounded-xl">
                  Chưa có lịch sử tự động chặn nào
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
