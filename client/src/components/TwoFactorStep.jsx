import { useState } from 'react';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import './TwoFactorStep.css';

/** Second step of signing in: the 6-digit code from the authenticator app, or a backup code. */
export default function TwoFactorStep({ challengeToken, onDone, onCancel }) {
  const { completeTwoFactor } = useAuth();
  const [useBackup, setUseBackup] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!code.trim()) { setError(useBackup ? 'Enter one of your backup codes.' : 'Enter the 6-digit code from your app.'); return; }
    setBusy(true);
    setError('');
    try {
      const data = await completeTwoFactor(challengeToken, code.trim());
      onDone(data);
    } catch (err) {
      setError(err.message || 'That code is not correct.');
      setBusy(false);
    }
  };

  return (
    <form className="tfs" onSubmit={submit} noValidate>
      <div className="tfs-icon"><ShieldCheck size={28} /></div>
      <h2>Two-step verification</h2>
      <p className="tfs-sub">
        {useBackup
          ? 'Enter one of the backup codes you saved when you turned this on. Each code works once.'
          : 'Open your authenticator app and enter the 6-digit code for Earts.'}
      </p>

      {error && <div className="auth-error" role="alert">{error}</div>}

      <div className="form-group">
        <label htmlFor="tfs-code">{useBackup ? 'Backup code' : 'Authentication code'}</label>
        {useBackup ? (
          <input id="tfs-code" type="text" value={code} maxLength={14} autoComplete="off" autoCapitalize="none" spellCheck={false}
            placeholder="abcde-fghij" onChange={e => setCode(e.target.value)} autoFocus />
        ) : (
          <input id="tfs-code" className="tfs-digits" type="text" value={code} maxLength={7} inputMode="numeric" pattern="[0-9 ]*"
            autoComplete="one-time-code" placeholder="123 456" onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))} autoFocus />
        )}
      </div>

      <button type="submit" className="btn-primary auth-submit" disabled={busy}>{busy ? 'Checking…' : 'Verify and sign in'}</button>

      <div className="tfs-links">
        <button type="button" onClick={() => { setUseBackup(v => !v); setCode(''); setError(''); }}>
          {useBackup ? 'Use my authenticator app instead' : 'Use a backup code'}
        </button>
        <button type="button" onClick={onCancel}><ArrowLeft size={13} /> Back to sign in</button>
      </div>
    </form>
  );
}
