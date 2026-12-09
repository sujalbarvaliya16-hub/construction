import { useState } from 'react';
import { Building2, ReceiptText, FileBarChart2, Eye, EyeOff } from 'lucide-react';
import { login, API_URL } from '../data/storage/apiStore.js';

const FEATURES = [
  { icon: Building2, title: 'Projects & BOQ', text: 'Sites, BOQ items, daily progress and sub-contractor work orders' },
  { icon: ReceiptText, title: 'Transactions', text: 'Invoices, bills, payments, advances and settlement' },
  { icon: FileBarChart2, title: 'Reporting', text: 'Party balances, GST, profit & loss and PDF / Excel export' },
];

// Shown when the app runs against the backend and nobody is logged in on this browser.
export default function Login({ onDone }) {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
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
      setError(err.message === 'Failed to fetch' ? `Cannot reach the server at ${API_URL}. It may be waking up (wait a minute and retry), or the address / CORS_ORIGIN is wrong.` : err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-split">
      <section className="login-hero">
        <div className="login-brand">
          <span className="login-logo">S</span>
          <div><b>Shriji Construction</b><small>Site &amp; Accounts</small></div>
        </div>
        <div className="login-pitch">
          <h1>Your construction business, in one place.</h1>
          <ul>
            {FEATURES.map((f) => (
              <li key={f.title}>
                <span className="login-ico"><f.icon /></span>
                <div><b>{f.title}</b><span>{f.text}</span></div>
              </li>
            ))}
          </ul>
        </div>
        <svg className="login-rings" viewBox="0 0 600 600" aria-hidden="true">
          <g fill="none" stroke="currentColor">
            <circle cx="330" cy="330" r="270" strokeWidth="2" />
            <circle cx="330" cy="330" r="230" strokeWidth="18" opacity=".55" />
            <circle cx="330" cy="330" r="165" strokeWidth="3" />
            <circle cx="330" cy="330" r="110" strokeWidth="3" />
            <circle cx="330" cy="330" r="64" strokeWidth="3" />
            <line x1="330" y1="10" x2="330" y2="140" strokeWidth="4" />
            <line x1="10" y1="330" x2="140" y2="330" strokeWidth="4" />
          </g>
        </svg>
      </section>

      <section className="login-side">
        <form className="login-form" onSubmit={submit}>
          <h2>Sign in</h2>
          <p>Enter the app password to continue.</p>
          <label htmlFor="pw">Password</label>
          <div className="login-pw">
            <input id="pw" type={show ? 'text' : 'password'} autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff /> : <Eye />}</button>
          </div>
          {error && <div className="login-error">{error}</div>}
          <button className="login-submit" disabled={busy || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
    </div>
  );
}
