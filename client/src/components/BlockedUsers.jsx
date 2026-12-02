import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserX } from 'lucide-react';
import { api } from '../utils/api';
import Avatar from './Avatar';
import LoadError from './LoadError';
import './BlockedUsers.css';

/** Settings → Blocked users */
export default function BlockedUsers() {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState('');

  const load = useCallback(() => {
    setError('');
    api.get('/blocks').then(setPeople).catch(err => setError(err.message || 'Unable to load your blocked list.'));
  }, []);

  useEffect(() => { load(); }, [load]);

  const unblock = async (person) => {
    setBusyId(person.id);
    setActionError('');
    try {
      await api.delete(`/blocks/${encodeURIComponent(person.username)}`);
      setPeople(current => current.filter(item => item.id !== person.id));
    } catch (err) {
      setActionError(err.message || 'Unable to unblock this person.');
    } finally {
      setBusyId('');
    }
  };

  if (error) return <LoadError title="Couldn’t load your blocked list" message={error} onRetry={load} />;
  if (!people) return <p className="bu-loading" role="status">Loading…</p>;

  return (
    <div className="bu">
      {actionError && <p className="bu-error" role="alert">{actionError}</p>}
      {people.length === 0 ? (
        <div className="bu-empty">
          <UserX size={30} />
          <h4>You haven’t blocked anyone</h4>
          <p>If someone bothers you, open their profile and choose Block. They won’t be told.</p>
        </div>
      ) : (
        <ul className="bu-list">
          {people.map(person => (
            <li key={person.id}>
              <Link to={`/profile/${person.username}`} className="bu-person">
                <Avatar seed={person.avatarSeed || person.username} src={person.avatar} size={40} />
                <span><strong>{person.name}</strong><small>@{person.username}</small></span>
              </Link>
              <button type="button" className="btn-outline" onClick={() => unblock(person)} disabled={busyId === person.id}>
                {busyId === person.id ? 'Unblocking…' : 'Unblock'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
