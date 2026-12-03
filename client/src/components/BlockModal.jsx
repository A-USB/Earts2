import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban } from 'lucide-react';
import { api } from '../utils/api';
import './BlockModal.css';

/** Confirm blocking someone. They are not told. */
export default function BlockModal({ person, onClose, onBlocked }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cardRef = useRef(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cardRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [onClose, busy]);

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/blocks/${encodeURIComponent(person.username)}`);
      onBlocked?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to block this person.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="bm-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className="bm-card" role="alertdialog" aria-modal="true" aria-labelledby="bm-title" aria-describedby="bm-desc" tabIndex={-1} ref={cardRef}>
        <div className="bm-icon"><Ban size={24} /></div>
        <h3 id="bm-title">Block {person.name}?</h3>
        <div id="bm-desc" className="bm-body">
          <p>Once you block <strong>@{person.username}</strong>:</p>
          <ul>
            <li>You can’t message, follow, or comment on each other’s work, and they can’t send you commission requests.</li>
            <li>Any follows between you are removed.</li>
            <li>Their work and comments are hidden from your feed, search and gallery.</li>
            <li>Orders and commissions already in progress are not affected.</li>
          </ul>
          <p>They won’t be told. You can unblock them any time in Settings.</p>
        </div>
        {error && <p className="bm-error" role="alert">{error}</p>}
        <div className="bm-actions">
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="bm-danger" onClick={confirm} disabled={busy}>{busy ? 'Blocking…' : 'Block'}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
