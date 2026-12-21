import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Download, Lock, LogOut, RefreshCw } from 'lucide-react';

interface DownloadFilePayload {
  filename: string;
  sizeBytes: number;
  updatedAt: string;
  truncated: boolean;
  content: string;
}

interface DownloadablesPageProps {
  onBackToGame: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DownloadablesPage({ onBackToGame }: DownloadablesPageProps) {
  const [checking, setChecking] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [token, setToken] = useState<string | null>(null);

  const [keyInput, setKeyInput] = useState('');
  const [confirmKeyInput, setConfirmKeyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [kind, setKind] = useState<'leaderboard' | 'matches'>('leaderboard');
  const [data, setData] = useState<DownloadFilePayload | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/downloadables/status', { cache: 'no-store' });
        if (!res.ok) throw new Error('Status check failed');
        const json = (await res.json()) as { configured: boolean; authenticated: boolean };
        if (active) {
          setConfigured(json.configured);
        }
      } catch {
        if (active) setAuthError('Unable to reach server right now.');
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadFile = useCallback(async (target: 'leaderboard' | 'matches', activeToken: string) => {
    setLoadingFile(true);
    setFileError(null);
    try {
      const res = await fetch(`/api/downloadables/${target}`, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${activeToken}`,
        },
      });
      if (res.status === 401) {
        setToken(null);
        setData(null);
        setAuthError('Session expired. Enter your access key again.');
        return;
      }
      if (!res.ok) throw new Error('Read failed');
      const json = (await res.json()) as DownloadFilePayload;
      setData(json);
    } catch {
      setFileError('Unable to load file right now.');
    } finally {
      setLoadingFile(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      void loadFile(kind, token);
    }
  }, [kind, token, loadFile]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (!configured) {
      if (keyInput.trim().length < 8) {
        setAuthError('Choose an access key with at least 8 characters.');
        return;
      }
      if (keyInput !== confirmKeyInput) {
        setAuthError('Access keys do not match.');
        return;
      }
    } else if (!keyInput.trim()) {
      setAuthError('Enter your access key.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = configured ? '/api/downloadables/login' : '/api/downloadables/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: keyInput }),
      });
      const json = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !json.token) {
        setAuthError(json.error || 'Could not verify access key.');
        return;
      }
      setConfigured(true);
      setKeyInput('');
      setConfirmKeyInput('');
      setToken(json.token);
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownload = async () => {
    if (!token) return;
    setDownloading(true);
    setFileError(null);
    try {
      const res = await fetch(`/api/downloadables/${kind}/download`, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.status === 401) {
        setToken(null);
        setData(null);
        setAuthError('Session expired. Enter your access key again.');
        return;
      }
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const filename =
        kind === 'leaderboard'
          ? 'raise-the-flag-leaderboard.txt'
          : 'raise-the-flag-matches.txt';
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setFileError('Could not download file.');
    } finally {
      setDownloading(false);
    }
  };

  const handleLogout = async () => {
    const activeToken = token;
    setToken(null);
    setData(null);
    setKeyInput('');
    if (activeToken) {
      try {
        await fetch('/api/downloadables/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${activeToken}` },
        });
      } catch {
        // Ignore logout network error.
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F8] text-[#0F172A]">
      <header className="bg-white border-b border-[#DCE2E8]">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Lock className="w-4 h-4 text-[#475569] shrink-0" aria-hidden="true" />
            <span className="font-display text-2xl font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap">
              Downloadables
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {token && (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={onBackToGame}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#0F172A] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Game
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-6 py-10">
        {checking ? (
          <div className="max-w-md mx-auto rounded-xl border border-[#DCE2E8] bg-white p-8 text-center text-sm text-[#475569]">
            Checking access status...
          </div>
        ) : !token ? (
          <div className="max-w-md mx-auto rounded-xl border border-[#DCE2E8] bg-white p-6 sm:p-8">
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#0F172A]">
              {configured ? 'Enter Access Key' : 'Set Up Access Key'}
            </h1>
            <p className="mt-1.5 text-sm text-[#475569]">
              {configured
                ? 'This page is restricted. Enter your access key to view and export records.'
                : 'No access key has been configured yet. Create a private key to lock this page.'}
            </p>

            <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
              <label className="block">
                <span className="block text-xs font-medium text-[#334155] mb-1.5">
                  {configured ? 'Access Key' : 'New Access Key (min 8 characters)'}
                </span>
                <input
                  type="password"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  autoComplete={configured ? 'current-password' : 'new-password'}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-sm text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                />
              </label>

              {!configured && (
                <label className="block">
                  <span className="block text-xs font-medium text-[#334155] mb-1.5">
                    Confirm Access Key
                  </span>
                  <input
                    type="password"
                    value={confirmKeyInput}
                    onChange={(e) => setConfirmKeyInput(e.target.value)}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    className="w-full h-11 px-3.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-sm text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                  />
                </label>
              )}

              {authError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-60 text-white text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F172A]"
              >
                {submitting ? 'Verifying...' : configured ? 'Unlock' : 'Save Key & Unlock'}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DCE2E8]">
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A]">
                  Private Export Records
                </h1>
                <p className="mt-1 text-sm text-[#475569]">
                  Protected view. Access token stays in memory for this tab only.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#E9EEF3]"
                  role="group"
                  aria-label="Choose record file"
                >
                  <button
                    type="button"
                    onClick={() => setKind('leaderboard')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8] ${
                      kind === 'leaderboard'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Leaderboard
                  </button>
                  <button
                    type="button"
                    onClick={() => setKind('matches')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8] ${
                      kind === 'matches'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Match Log
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void loadFile(kind, token)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE2E8] bg-white text-[#0F172A] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingFile ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Refresh
                </button>

                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={downloading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#0F172A] text-white hover:bg-[#1E293B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  {downloading ? 'Downloading...' : 'Download File'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#DCE2E8] bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#F8FAFC] border-b border-[#DCE2E8] text-xs font-mono text-[#475569]">
                <span className="font-medium text-[#0F172A]">
                  {data ? data.filename : 'Loading...'}
                </span>
                {data && (
                  <span className="tabular-nums">
                    {formatBytes(data.sizeBytes)} · Updated {new Date(data.updatedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>

              {fileError ? (
                <div className="p-6 text-sm text-[#B91C1C]">{fileError}</div>
              ) : (
                <pre className="p-4 sm:p-5 overflow-x-auto max-h-[520px] text-xs leading-relaxed font-mono text-[#1E293B] bg-[#FCFDFF] whitespace-pre">
                  {data ? data.content : 'Loading file contents...'}
                </pre>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
