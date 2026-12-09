import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { login } from '../data/storage/apiStore.js';

// Shown when the app runs against the backend and nobody is logged in on this browser.
export default function Login({ onDone }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(password);
      onDone();
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? 'Cannot reach the server. It may be starting up — try again in a minute.' : err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="co-avatar" style={{ width: 52, height: 52, fontSize: 18 }}>SC</div>
        <h1>Shriji Construction</h1>
        <p>Site & accounts</p>
        <label className="field">
          <span style={{ fontSize: 13, fontWeight: 500 }}>App password</span>
          <input className="input" type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <div className="field-error">{error}</div>}
        <button className="btn btn-primary" disabled={busy || !password} style={{ width: '100%', justifyContent: 'center' }}><LogIn /> {busy ? 'Checking…' : 'Log in'}</button>
      </form>
    </div>
  );
}
