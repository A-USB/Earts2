import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff, Copy, Download, Check, KeyRound } from 'lucide-react';
import { api } from '../utils/api';
import LoadError from './LoadError';
import './TwoFactorCard.css';

const groupKey = (secret) => secret.replace(/(.{4})/g, '$1 ').trim();
const formatDate = (value) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** Settings → Security: turn two-step verification on or off and manage backup codes. */
export default function TwoFactorCard() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('status'); // status | setup | codes | disable | regenerate
  const [setup, setSetup] = useState(null);
  const [backupCodes, setBackupCodes] = useState([]);
  const [saved, setSaved] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(() => {
    setError('');
    api.get('/2fa/status').then(setStatus).catch(err => setError(err.message || 'Unable to load your security settings.'));
  }, []);

  useEffect(() => { load(); }, [load]);

  const reset = () => { setCode(''); setPassword(''); setFormError(''); setBusy(false); };
  const goTo = (next) => { reset(); setView(next); };

  const run = async (task) => {
    setBusy(true);
    setFormError('');
    try { await task(); } catch (err) { setFormError(err.message || 'Something went wrong.'); } finally { setBusy(false); }
  };

  const startSetup = () => run(async () => {
    setSetup(await api.post('/2fa/setup'));
    setView('setup');
  });

  const confirmSetup = (event) => {
    event.preventDefault();
    run(async () => {
      const result = await api.post('/2fa/enable', { code });
      setBackupCodes(result.backupCodes);
      setSaved(false);
      setSetup(null);
      setCode('');
      setView('codes');
      load();
    });
  };

  const submitSensitive = (path, after) => (event) => {
    event.preventDefault();
    run(async () => {
      const result = await api.post(path, { code, ...(status.requiresPassword ? { password } : {}) });
      after(result);
    });
  };

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      setFormError('Copying isn’t available here. Select the text and copy it yourself.');
    }
  };

  const downloadCodes = () => {
    const text = `Earts backup codes\nEach code works once. Keep them somewhere safe.\n\n${backupCodes.join('\n')}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'earts-backup-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <LoadError title="Couldn’t load your security settings" message={error} onRetry={load} />;
  if (!status) return <p className="tf-loading" role="status">Loading…</p>;

  const codeField = (
    <div className="tf-field">
      <label htmlFor="tf-code">6-digit code from your app, or a backup code</label>
      <input id="tf-code" type="text" value={code} maxLength={14} autoComplete="one-time-code" onChange={e => setCode(e.target.value)} />
    </div>
  );
  const passwordField = status.requiresPassword && (
    <div className="tf-field">
      <label htmlFor="tf-password">Your password</label>
      <input id="tf-password" type="password" value={password} autoComplete="current-password" onChange={e => setPassword(e.target.value)} />
    </div>
  );

  return (
    <div className="tf">
      {view === 'status' && (
        status.enabled ? (
          <>
            <div className="tf-status on">
              <ShieldCheck size={26} />
              <div>
                <h4>Two-step verification is on</h4>
                <p>{status.enabledAt ? `Since ${formatDate(status.enabledAt)}. ` : ''}Signing in needs a code from your authenticator app.</p>
              </div>
            </div>
            <p className={`tf-remaining${status.backupCodesRemaining <= 2 ? ' low' : ''}`}>
              <KeyRound size={14} /> {status.backupCodesRemaining} backup {status.backupCodesRemaining === 1 ? 'code' : 'codes'} left
              {status.backupCodesRemaining <= 2 ? '. Create new ones soon.' : ''}
            </p>
            <div className="tf-buttons">
              <button type="button" className="btn-outline" onClick={() => goTo('regenerate')}>New backup codes</button>
              <button type="button" className="tf-link-danger" onClick={() => goTo('disable')}>Turn off</button>
            </div>
          </>
        ) : (
          <>
            <div className="tf-status">
              <ShieldOff size={26} />
              <div>
                <h4>Two-step verification is off</h4>
                <p>Add a second check at sign-in so a stolen password isn’t enough to get into your account. You’ll use a free authenticator app on your phone.</p>
              </div>
            </div>
            {formError && <p className="tf-error" role="alert">{formError}</p>}
            <button type="button" className="btn-primary tf-main" onClick={startSetup} disabled={busy}>{busy ? 'Starting…' : 'Set up two-step verification'}</button>
          </>
        )
      )}

      {view === 'setup' && setup && (
        <form onSubmit={confirmSetup} noValidate className="tf-setup">
          <ol>
            <li>Install an authenticator app, for example Google Authenticator, Microsoft Authenticator, Authy or 1Password.</li>
            <li>
              In the app, add a new account and choose <strong>Enter a setup key</strong>. Use this key:
              <div className="tf-key">
                <code>{groupKey(setup.secret)}</code>
                <button type="button" className="btn-outline" onClick={() => copy(setup.secret, 'key')}>{copied === 'key' ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}</button>
              </div>
              <a className="tf-open" href={setup.otpauthUrl}>On your phone? Open in your authenticator app</a>
            </li>
            <li>Enter the 6-digit code the app shows to finish.</li>
          </ol>
          <div className="tf-field">
            <label htmlFor="tf-confirm">6-digit code</label>
            <input id="tf-confirm" className="tf-digits" type="text" value={code} maxLength={7} inputMode="numeric" autoComplete="one-time-code"
              placeholder="123 456" onChange={e => setCode(e.target.value.replace(/[^\d ]/g, ''))} autoFocus />
          </div>
          {formError && <p className="tf-error" role="alert">{formError}</p>}
          <div className="tf-buttons">
            <button type="button" className="btn-ghost" onClick={() => { setSetup(null); goTo('status'); }} disabled={busy}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy || code.replace(/\s/g, '').length !== 6}>{busy ? 'Checking…' : 'Turn on'}</button>
          </div>
        </form>
      )}

      {view === 'codes' && (
        <div className="tf-codes">
          <div className="tf-status on">
            <ShieldCheck size={26} />
            <div>
              <h4>Save your backup codes</h4>
              <p>If you lose your phone, these let you sign in. Each works once. <strong>They won’t be shown again.</strong></p>
            </div>
          </div>
          <ul className="tf-code-grid" aria-label="Backup codes">
            {backupCodes.map(item => <li key={item}><code>{item}</code></li>)}
          </ul>
          {formError && <p className="tf-error" role="alert">{formError}</p>}
          <div className="tf-buttons">
            <button type="button" className="btn-outline" onClick={() => copy(backupCodes.join('\n'), 'codes')}>{copied === 'codes' ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy all</>}</button>
            <button type="button" className="btn-outline" onClick={downloadCodes}><Download size={13} /> Download</button>
          </div>
          <label className="tf-ack"><input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} /> I’ve saved these codes somewhere safe</label>
          <button type="button" className="btn-primary tf-main" disabled={!saved} onClick={() => { setBackupCodes([]); goTo('status'); }}>Done</button>
        </div>
      )}

      {view === 'disable' && (
        <form onSubmit={submitSensitive('/2fa/disable', () => { goTo('status'); load(); })} noValidate className="tf-form">
          <h4>Turn off two-step verification?</h4>
          <p>Your account will only be protected by your password. Confirm it’s you:</p>
          {passwordField}
          {codeField}
          {formError && <p className="tf-error" role="alert">{formError}</p>}
          <div className="tf-buttons">
            <button type="button" className="btn-ghost" onClick={() => goTo('status')} disabled={busy}>Keep it on</button>
            <button type="submit" className="tf-danger" disabled={busy || !code.trim()}>{busy ? 'Turning off…' : 'Turn off'}</button>
          </div>
        </form>
      )}

      {view === 'regenerate' && (
        <form onSubmit={submitSensitive('/2fa/backup-codes', (result) => { setBackupCodes(result.backupCodes); setSaved(false); goTo('codes'); load(); })} noValidate className="tf-form">
          <h4>Create new backup codes</h4>
          <p>This replaces your current codes. The old ones stop working. Confirm it’s you:</p>
          {passwordField}
          {codeField}
          {formError && <p className="tf-error" role="alert">{formError}</p>}
          <div className="tf-buttons">
            <button type="button" className="btn-ghost" onClick={() => goTo('status')} disabled={busy}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy || !code.trim()}>{busy ? 'Creating…' : 'Create new codes'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
