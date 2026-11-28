import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MailX, CheckCircle2 } from 'lucide-react';
import { api } from '../utils/api';
import './Unsubscribe.css';

const LABELS = { messages: 'new message', orders: 'order', commissions: 'commission', updates: 'activity and update' };

/** Opened from the link at the bottom of every email. One click, no sign-in needed. */
export default function Unsubscribe() {
  const [params] = useSearchParams();
  const u = params.get('u') || '';
  const c = params.get('c') || '';
  const t = params.get('t') || '';
  const [state, setState] = useState('ready'); // ready | busy | done | error
  const [message, setMessage] = useState('');
  const missing = !u || !c || !t;

  const confirm = async () => {
    setState('busy');
    try {
      await api.post('/email/unsubscribe', { u, c, t });
      setState('done');
    } catch (err) {
      setMessage(err.message || 'This link is not valid.');
      setState('error');
    }
  };

  return (
    <div className="unsubscribe-page page-wrapper">
      <div className="unsubscribe-card card">
        {state === 'done' ? (
          <>
            <CheckCircle2 size={40} className="us-ok" />
            <h1>You’re unsubscribed</h1>
            <p>We won’t send you any more {LABELS[c] || ''} emails. You’ll still see these in the app.</p>
            <Link to="/settings" className="btn-outline">Manage email settings</Link>
          </>
        ) : missing || state === 'error' ? (
          <>
            <MailX size={40} className="us-bad" />
            <h1>This link isn’t valid</h1>
            <p>{message || 'It may be incomplete or out of date. You can change your email settings any time after signing in.'}</p>
            <Link to="/settings" className="btn-outline">Go to settings</Link>
          </>
        ) : (
          <>
            <MailX size={40} className="us-icon" />
            <h1>Stop {LABELS[c] || 'these'} emails?</h1>
            <p>You’ll no longer get {LABELS[c] ? `${LABELS[c]} ` : ''}emails from Earts. Notifications in the app stay as they are.</p>
            <button type="button" className="btn-primary" onClick={confirm} disabled={state === 'busy'}>{state === 'busy' ? 'Updating…' : 'Yes, unsubscribe'}</button>
            <Link to="/" className="us-cancel">Keep them</Link>
          </>
        )}
      </div>
    </div>
  );
}
