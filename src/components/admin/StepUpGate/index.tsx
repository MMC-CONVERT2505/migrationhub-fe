import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { stepUpService } from '@/api/stepUp';
import { getStepUpToken, subscribeStepUp } from '@/store/stepUpStore';

/**
 * Asks for the signed-in super admin's password before a destructive tool opens. The tool is not mounted (so it
 * loads nothing) until the server has confirmed the password, and it hides again when that confirmation expires.
 */
export const StepUpGate: React.FC<{ tool: string; children: React.ReactNode }> = ({ tool, children }) => {
  const token = useSyncExternalStore(subscribeStepUp, () => getStepUpToken());
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const wasUnlocked = useRef(false);
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    if (token) wasUnlocked.current = true;
    else if (wasUnlocked.current) setExpired(true);
  }, [token]);

  if (token) return <>{children}</>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await stepUpService.verify(password);
      setExpired(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not confirm your password. Please try again.');
    } finally {
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto mt-12">
      <form onSubmit={submit} className="bg-white border border-border rounded-xl p-6 shadow-card" aria-labelledby={`${inputId}-title`}>
        <h1 id={`${inputId}-title`} className="text-lg font-bold text-text-primary">Confirm it&apos;s you</h1>
        <p className="mt-1 text-sm text-text-secondary">
          {tool} permanently deletes data. Enter your password to open it. You stay unlocked for 10 minutes on this tab.
        </p>
        {expired && !error && (
          <p role="status" className="mt-3 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Your confirmation expired. Enter your password again to continue.
          </p>
        )}
        <label htmlFor={inputId} className="block mt-4 text-sm font-medium text-text-primary">
          Password
        </label>
        <input
          id={inputId}
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          value={password}
          disabled={busy}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-border bg-white text-text-primary focus:outline-none focus:ring-2 focus:ring-blue-500/30"
        />
        {error && (
          <p id={errorId} role="alert" className="mt-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 flex items-center justify-end gap-3">
          <Link to="/admin" className="px-4 py-2 text-sm font-semibold text-text-secondary hover:text-text-primary">
            Cancel
          </Link>
          <button
            type="submit"
            disabled={busy || !password}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
          >
            {busy ? 'Checking…' : 'Confirm'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default StepUpGate;
