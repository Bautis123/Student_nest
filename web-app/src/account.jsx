import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, KeyRound, Check } from 'lucide-react';
import { api } from './api';
import { useApp } from './context';
import { Field } from './components';

const MIN_LENGTH = 8;

/** Landlords replace their password, e.g. a temporary one an admin gave them. */
export function ChangePassword() {
  const { session } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function submit(event) {
    event.preventDefault(); setError('');
    const form = new FormData(event.currentTarget);
    const current = form.get('current_password');
    const next = form.get('new_password');
    if (next !== form.get('confirm_password')) { setError('The new passwords don’t match.'); return; }
    setBusy(true);
    try {
      await api('/account/password', { token: session.token, method: 'PUT', body: { current_password: current, new_password: next } });
      setDone(true); event.target.reset();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return <div className="container narrow-page">
    <Link to="/landlord" className="back-link"><ArrowLeft size={16} />My listings</Link>
    <div className="page-heading"><p className="eyebrow">Your account</p><h1>Change your password.</h1><p className="muted">If an admin gave you a temporary password, replace it with one only you know.</p></div>
    {done && <div className="pay-status success" role="status"><Check size={24} /><div><h3>Password changed</h3><p>Use your new password next time you sign in.</p></div></div>}
    <form className="panel" onSubmit={submit}>
      <Field label="Current password" name="current_password" type="password" autoComplete="current-password" required />
      <Field label="New password" name="new_password" type="password" autoComplete="new-password" required minLength={MIN_LENGTH} maxLength={128} />
      <Field label="Confirm new password" name="confirm_password" type="password" autoComplete="new-password" required minLength={MIN_LENGTH} maxLength={128} />
      <p className="form-hint">Use at least {MIN_LENGTH} characters.</p>
      {error && <p className="error-message" role="alert">{error}</p>}
      <button className="button" disabled={busy}><KeyRound size={17} />{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  </div>;
}
