import { useState } from 'react';
import { Building2, ReceiptText, FileBarChart2, Eye, EyeOff } from 'lucide-react';
import { login, forgotPassword, resetPassword, API_URL } from '../data/storage/apiStore.js';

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
  const [resetToken] = useState(() => new URLSearchParams(location.search).get('reset'));
  const [mode, setMode] = useState(resetToken ? 'reset' : 'signin'); // signin · forgot · sent · reset
  const [sentTo, setSentTo] = useState('');
  const [password2, setPassword2] = useState('');

  const go = (m) => { setMode(m); setError(null); setPassword(''); setPassword2(''); };
  async function run(fn) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? `Cannot reach the server at ${API_URL}. It may be waking up (wait a minute and retry), or the address / CORS_ORIGIN is wrong.` : err.message);
    } finally {
      setBusy(false);
    }
  }
  const submit = (e) => { e.preventDefault(); run(async () => { await login(password); onDone(); }); };
  const askReset = (e) => { e.preventDefault(); run(async () => { setSentTo(await forgotPassword()); setMode('sent'); }); };
  const saveNew = (e) => {
    e.preventDefault();
    if (password !== password2) return setError('The two passwords are not the same.');
    run(async () => {
      await resetPassword(resetToken, password);
      history.replaceState(null, '', location.pathname);
      onDone();
    });
  };
  const pwBox = (id, value, set, auto, focus) => (
    <div className="login-pw">
      <input id={id} type={show ? 'text' : 'password'} autoFocus={focus} autoComplete={auto} value={value} onChange={(e) => set(e.target.value)} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff /> : <Eye />}</button>
    </div>
  );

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
        {mode === 'signin' && (
          <form className="login-form" onSubmit={submit}>
            <h2>Sign in</h2>
            <p>Enter the app password to continue.</p>
            <label htmlFor="pw">Password</label>
            {pwBox('pw', password, setPassword, 'current-password', true)}
            {error && <div className="login-error">{error}</div>}
            <button className="login-submit" disabled={busy || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
            <button type="button" className="login-link" onClick={() => go('forgot')}>Forgot password?</button>
          </form>
        )}
        {mode === 'forgot' && (
          <form className="login-form" onSubmit={askReset}>
            <h2>Forgot password</h2>
            <p>We will email a link to the owner's email address. Open it to set a new password.</p>
            {error && <div className="login-error">{error}</div>}
            <button className="login-submit" disabled={busy}>{busy ? 'Sending…' : 'Email me a reset link'}</button>
            <button type="button" className="login-link" onClick={() => go('signin')}>Back to sign in</button>
          </form>
        )}
        {mode === 'sent' && (
          <div className="login-form">
            <h2>Check your email</h2>
            <p>A reset link was sent to <b>{sentTo}</b>. It works once, for 30 minutes. Look in Spam if it is not in the inbox.</p>
            <button type="button" className="login-link" onClick={() => go('signin')}>Back to sign in</button>
          </div>
        )}
        {mode === 'reset' && (
          <form className="login-form" onSubmit={saveNew}>
            <h2>Set a new password</h2>
            <p>Choose the new app password (at least 6 characters).</p>
            <label htmlFor="npw">New password</label>
            {pwBox('npw', password, setPassword, 'new-password', true)}
            <label htmlFor="npw2">Type it again</label>
            {pwBox('npw2', password2, setPassword2, 'new-password', false)}
            {error && <div className="login-error">{error}</div>}
            <button className="login-submit" disabled={busy || password.length < 6 || !password2}>{busy ? 'Saving…' : 'Save and sign in'}</button>
            <button type="button" className="login-link" onClick={() => { history.replaceState(null, '', location.pathname); go('signin'); }}>Back to sign in</button>
          </form>
        )}
      </section>
    </div>
  );
}
