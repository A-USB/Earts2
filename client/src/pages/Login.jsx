import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, CheckCircle, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EartsLogo } from '../components/EartsLogo';
import ThemeToggle from '../components/ThemeToggle';
import GoogleAuthButton from '../components/GoogleAuthButton';
import TwoFactorStep from '../components/TwoFactorStep';
import './Auth.css';

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState(null); // set when the account needs a two-step code
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Where the visitor was heading (set by the landing page cards). Internal paths only.
  const rawFrom = location.state?.from;
  const returnTo = typeof rawFrom === 'string' && rawFrom.startsWith('/') && !rawFrom.startsWith('//') ? rawFrom : null;
  const notice = returnTo ? location.state?.notice : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const data = await login(form.email, form.password);
      if (data.twoFactorRequired) { setChallenge(data.challengeToken); return; }
      navigate(returnTo || '/feed', { replace: true });
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="auth-page auth-page--boxed">
      <div className="auth-topbar">
        <Link to="/" className="auth-logo-link" title="Earts Home">
          <EartsLogo size={32} />
        </Link>
        <ThemeToggle />
      </div>

      <div className="auth-card">
        <div className="auth-left">
          <div className="auth-left-content">
            <span className="eyebrow">Artist Community</span>
            <h2>Where artists grow, share & thrive together</h2>
            <p>Join thousands of artists sharing, growing, and turning their passion into livelihood.</p>
            <ul className="auth-features">
              {['Showcase your artwork to the world', 'Collaborate with fellow creators', 'Sell your work in our marketplace'].map(f => (
                <li key={f}><CheckCircle size={16} /> {f}</li>
              ))}
            </ul>
          </div>
        </div>
        <div className="auth-right">
          {challenge ? (
            <TwoFactorStep
              challengeToken={challenge}
              onDone={() => navigate(returnTo || '/feed', { replace: true })}
              onCancel={() => { setChallenge(null); setError(''); }}
            />
          ) : (<>
          <h2>Welcome Back</h2>
          <p className="auth-subtitle">Sign in to your Earts account</p>

          <GoogleAuthButton onError={setError} onTwoFactor={setChallenge} redirectTo={returnTo} mode="signin" />

          <div className="auth-divider"><span>or sign in with email</span></div>

          {notice && !error && <div className="auth-notice" role="status"><Lock size={16} aria-hidden="true" /><span>{notice}</span></div>}
          {error && <div className="auth-error">{error}</div>}

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label>Email address</label>
              <input type="email" placeholder="you@example.com" value={form.email}
                onChange={e => setForm(p => ({ ...p, email: e.target.value }))} maxLength={254} autoComplete="email" required />
            </div>
            <div className="form-group">
              <label>Password</label>
              <div className="input-wrap">
                <input type={showPass ? 'text' : 'password'} placeholder="••••••••" value={form.password}
                  onChange={e => setForm(p => ({ ...p, password: e.target.value }))} maxLength={128} autoComplete="current-password" required />
                <button type="button" className="input-icon" onClick={() => setShowPass(!showPass)}>
                  {showPass ? <EyeOff size={16}/> : <Eye size={16}/>}
                </button>
              </div>
            </div>
            <Link to="/forgot-password" className="forgot-link">Forgot password?</Link>
            <button type="submit" className="btn-primary auth-submit" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
          <p className="auth-switch">
            Don't have an account? <Link to="/signup">Join Earts for free.</Link>
          </p>
          </>)}
        </div>
      </div>
    </div>
  );
}
