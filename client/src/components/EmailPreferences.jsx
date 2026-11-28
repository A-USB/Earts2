import { useCallback, useEffect, useState } from 'react';
import { Mail, Send } from 'lucide-react';
import { api } from '../utils/api';
import LoadError from './LoadError';
import './EmailPreferences.css';

/** Settings → Notifications: which emails you receive. Saved straight away, off until you turn them on. */
export default function EmailPreferences() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [savingKey, setSavingKey] = useState('');
  const [saveError, setSaveError] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const load = useCallback(() => {
    setError('');
    api.get('/email/preferences').then(setData).catch(err => setError(err.message || 'Unable to load your email settings.'));
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggle = async (id, value) => {
    setSaveError('');
    setSavingKey(id);
    const previous = data.prefs;
    setData(current => ({ ...current, prefs: { ...current.prefs, [id]: value } }));
    try {
      const result = await api.put('/email/preferences', { [id]: value });
      setData(current => ({ ...current, prefs: result.prefs }));
    } catch (err) {
      setData(current => ({ ...current, prefs: previous }));
      setSaveError(err.message || 'Unable to save that change.');
    } finally {
      setSavingKey('');
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await api.post('/email/test'));
    } catch (err) {
      setTestResult({ sent: false, reason: 'error', message: err.message });
    } finally {
      setTesting(false);
    }
  };

  if (error) return <LoadError title="Couldn’t load your email settings" message={error} onRetry={load} />;
  if (!data) return <p className="ep-loading" role="status">Loading…</p>;

  const testMessage = !testResult ? '' : testResult.sent
    ? `Test email sent to ${testResult.address}. Check your inbox (and spam folder).`
    : testResult.mode === 'log' || testResult.mode === 'disabled'
      ? 'Email delivery isn’t set up on this server yet, so nothing was sent.'
      : testResult.reason === 'rate-limited'
        ? 'You’ve reached the email limit for now. Try again later.'
        : testResult.message || 'The email couldn’t be sent. Try again in a moment.';

  return (
    <div className="ep">
      <p className="ep-address"><Mail size={15} /> Emails go to <strong>{data.address}</strong></p>

      {!data.deliveryConfigured && (
        <p className="ep-notice" role="note">Email delivery isn’t set up on this server yet. You can save your choices now, and emails will start once it is.</p>
      )}

      <div className="notif-list">
        {data.categories.map(category => (
          <div key={category.id} className="notif-item">
            <div>
              <strong>{category.label}</strong>
              <span>{category.description}</span>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={Boolean(data.prefs[category.id])}
                disabled={savingKey === category.id}
                onChange={e => toggle(category.id, e.target.checked)}
                aria-label={`Email me about: ${category.label}`}
              />
              <span className="toggle-slider" />
            </label>
          </div>
        ))}
      </div>

      {saveError && <p className="ep-error" role="alert">{saveError}</p>}

      <p className="ep-footnote">Every email has a link to turn that kind off in one click. Likes, comments and new followers stay in the app and are never emailed.</p>

      <div className="ep-test">
        <button type="button" className="btn-outline" onClick={sendTest} disabled={testing}><Send size={14} /> {testing ? 'Sending…' : 'Send me a test email'}</button>
        {testMessage && <p className={`ep-test-result${testResult?.sent ? ' ok' : ''}`} role="status">{testMessage}</p>}
      </div>
    </div>
  );
}
