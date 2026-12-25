import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSignIn, useSignUp } from '@clerk/react/legacy';

function AuthPage({ initialMode = 'signin' }) {
  const navigate = useNavigate();
  const { isLoaded: signInLoaded, signIn, setActive: setSignInActive } = useSignIn();
  const { isLoaded: signUpLoaded, signUp, setActive: setSignUpActive } = useSignUp();

  const [mode, setMode] = useState(initialMode); // 'signin' | 'signup' | 'forgot' | 'verify'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Fallback code states (used only if Clerk instance requires email code on sign-up or forgot-password)
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setInfo('');
  };

  const getClerkError = (err, fallback) =>
    err?.errors?.[0]?.longMessage ||
    err?.errors?.[0]?.message ||
    err?.message ||
    fallback;

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!signInLoaded) return;
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const result = await signIn.create({
        identifier: email.trim(),
        password,
      });
      if (result.status === 'complete') {
        await setSignInActive({ session: result.createdSessionId });
        navigate('/dashboard', { replace: true });
      } else if (
        result.status === 'needs_second_factor' ||
        result.status === 'needs_client_trust'
      ) {
        const emailFactor = result.supportedSecondFactors?.find(
          (f) => f.strategy === 'email_code'
        );
        if (emailFactor) {
          await signIn.prepareSecondFactor({
            strategy: 'email_code',
            emailAddressId: emailFactor.emailAddressId,
          });
          setCode('');
          setMode('verify-signin');
          setInfo('Enter the verification code sent to your email to complete sign in.');
        } else {
          setError('Additional verification (' + result.status + ') is required by your Clerk instance settings.');
        }
      } else {
        setError('Additional verification (' + result.status + ') is required by your Clerk instance settings.');
      }
    } catch (err) {
      setError(getClerkError(err, 'Invalid email or password.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e) => {
    e.preventDefault();
    if (!signUpLoaded) return;
    setError('');
    setInfo('');

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    const parts = trimmedName.split(/\s+/);
    const firstName = parts[0];
    const lastName = parts.slice(1).join(' ') || undefined;

    setLoading(true);
    try {
      const result = await signUp.create({
        firstName,
        ...(lastName ? { lastName } : {}),
        emailAddress: email.trim(),
        password,
      });

      if (result.status === 'complete') {
        await setSignUpActive({ session: result.createdSessionId });
        navigate('/dashboard', { replace: true });
      } else {
        await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
        setMode('verify');
        setInfo('Enter the verification code sent to your email.');
      }
    } catch (err) {
      setError(getClerkError(err, 'Could not create account.'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySignIn = async (e) => {
    e.preventDefault();
    if (!signInLoaded) return;
    setError('');
    setLoading(true);
    try {
      const result = await signIn.attemptSecondFactor({
        strategy: 'email_code',
        code: code.trim(),
      });
      if (result.status === 'complete') {
        await setSignInActive({ session: result.createdSessionId });
        navigate('/dashboard', { replace: true });
      } else {
        setError('Verification incomplete. Please check the code.');
      }
    } catch (err) {
      setError(getClerkError(err, 'Invalid verification code.'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySignUp = async (e) => {
    e.preventDefault();
    if (!signUpLoaded) return;
    setError('');
    setLoading(true);
    try {
      const result = await signUp.attemptEmailAddressVerification({ code: code.trim() });
      if (result.status === 'complete') {
        await setSignUpActive({ session: result.createdSessionId });
        navigate('/dashboard', { replace: true });
      } else {
        setError('Verification incomplete. Please check the code.');
      }
    } catch (err) {
      setError(getClerkError(err, 'Invalid verification code.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSendResetCode = async (e) => {
    e.preventDefault();
    if (!signInLoaded) return;
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await signIn.create({
        strategy: 'reset_password_email_code',
        identifier: email.trim(),
      });
      setInfo('Reset code sent to your email. Enter the code and your new password below.');
      setMode('forgot-confirm');
    } catch (err) {
      setError(getClerkError(err, 'Could not send reset code.'));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e) => {
    e.preventDefault();
    if (!signInLoaded) return;
    setError('');
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const result = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code',
        code: code.trim(),
        password: newPassword,
      });
      if (result.status === 'complete') {
        await setSignInActive({ session: result.createdSessionId });
        navigate('/dashboard', { replace: true });
      } else {
        setError('Could not complete password reset.');
      }
    } catch (err) {
      setError(getClerkError(err, 'Invalid code or password.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="campus-auth-shell">
      {/* Top Navbar */}
      <header className="campus-navbar">
        <div className="campus-nav-left">
          <img src="/psg-logo.png" alt="PSG iTech" className="campus-nav-logo" />
        </div>
        <div className="campus-nav-center">Lost &amp; Found</div>
        <div className="campus-nav-right" />
      </header>

      {/* Main Background + Centered White Card */}
      <main
        className="campus-auth-main"
        style={{ backgroundImage: "url('/campus-bg.jpg')" }}
      >
        <div className="campus-auth-card">
          {(mode === 'signin' || mode === 'signup') && (
            <>
              <h1 className="campus-card-title">
                {mode === 'signin' ? 'Welcome Back' : 'Create account'}
              </h1>
              <p className="campus-card-subtitle">
                {mode === 'signin'
                  ? 'Sign in to report lost items, claim found items, and track handovers.'
                  : 'Join Lost & Found to report items and coordinate verified handovers.'}
              </p>

              {/* Pill Switcher */}
              <div className="campus-pill-tabs">
                <button
                  type="button"
                  className={`campus-pill-tab ${mode === 'signin' ? 'active' : ''}`}
                  onClick={() => switchMode('signin')}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  className={`campus-pill-tab ${mode === 'signup' ? 'active' : ''}`}
                  onClick={() => switchMode('signup')}
                >
                  Create account
                </button>
              </div>
            </>
          )}

          {mode === 'forgot' && (
            <>
              <h1 className="campus-card-title">Forgot password</h1>
              <p className="campus-card-subtitle">
                Enter your email address to receive a password reset code.
              </p>
            </>
          )}

          {mode === 'forgot-confirm' && (
            <>
              <h1 className="campus-card-title">Reset password</h1>
              <p className="campus-card-subtitle">
                Enter the code sent to your email and choose a new password.
              </p>
            </>
          )}

          {mode === 'verify-signin' && (
            <form onSubmit={handleVerifySignIn} className="campus-form">
              <div className="campus-field">
                <label htmlFor="verify-signin-code">Verification code</label>
                <input
                  id="verify-signin-code"
                  type="text"
                  placeholder="Enter 6-digit code"
                  value={code}
                  onChange={(e) => { setCode(e.target.value); setError(''); }}
                  required
                />
              </div>
              <button type="submit" className="campus-submit-btn" disabled={loading}>
                {loading ? 'Verifying…' : 'Verify & Sign In'}
              </button>
              <div className="campus-card-footer">
                <button
                  type="button"
                  className="campus-link-btn"
                  onClick={() => switchMode('signin')}
                >
                  Back to Sign in
                </button>
              </div>
            </form>
          )}

          {mode === 'verify' && (
            <>
              <h1 className="campus-card-title">Verify email</h1>
              <p className="campus-card-subtitle">
                Enter the verification code sent to {email}.
              </p>
            </>
          )}

          {error && <div className="campus-alert campus-alert-error">{error}</div>}
          {info && <div className="campus-alert campus-alert-info">{info}</div>}

          {mode === 'signin' && (
            <form onSubmit={handleSignIn} className="campus-form">
              <div className="campus-field">
                <label htmlFor="auth-email">Email address</label>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  required
                  autoComplete="email"
                />
              </div>

              <div className="campus-field">
                <label htmlFor="auth-password">Password</label>
                <div className="campus-input-wrap">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(''); }}
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="campus-eye-btn"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? '🙈' : '👁'}
                  </button>
                </div>
              </div>

              <div className="campus-row-between">
                <label className="campus-checkbox">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  className="campus-link-btn"
                  onClick={() => switchMode('forgot')}
                >
                  Forgot password?
                </button>
              </div>

              <button type="submit" className="campus-submit-btn" disabled={loading}>
                {loading ? 'Signing in…' : 'Sign In'}
              </button>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignUp} className="campus-form">
              <div className="campus-field">
                <label htmlFor="reg-fullname">Full name</label>
                <input
                  id="reg-fullname"
                  type="text"
                  placeholder="Jane Smith"
                  value={fullName}
                  onChange={(e) => { setFullName(e.target.value); setError(''); }}
                  required
                  autoComplete="name"
                />
              </div>

              <div className="campus-field">
                <label htmlFor="reg-email">Email address</label>
                <input
                  id="reg-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  required
                  autoComplete="email"
                />
              </div>

              <div className="campus-field">
                <label htmlFor="reg-password">Password</label>
                <div className="campus-input-wrap">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(''); }}
                    required
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="campus-eye-btn"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? '🙈' : '👁'}
                  </button>
                </div>
              </div>

              <div className="campus-field">
                <label htmlFor="reg-confirm">Confirm password</label>
                <div className="campus-input-wrap">
                  <input
                    id="reg-confirm"
                    type={showConfirm ? 'text' : 'password'}
                    placeholder="Repeat password"
                    value={confirmPassword}
                    onChange={(e) => { setConfirmPassword(e.target.value); setError(''); }}
                    required
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="campus-eye-btn"
                    onClick={() => setShowConfirm((p) => !p)}
                    aria-label="Toggle confirm password visibility"
                  >
                    {showConfirm ? '🙈' : '👁'}
                  </button>
                </div>
              </div>

              <button type="submit" className="campus-submit-btn" disabled={loading}>
                {loading ? 'Creating account…' : 'Create account'}
              </button>

              <div className="campus-card-footer">
                Already have an account?{' '}
                <button
                  type="button"
                  className="campus-link-btn"
                  onClick={() => switchMode('signin')}
                >
                  Sign in
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleSendResetCode} className="campus-form">
              <div className="campus-field">
                <label htmlFor="forgot-email">Email address</label>
                <input
                  id="forgot-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }}
                  required
                />
              </div>
              <button type="submit" className="campus-submit-btn" disabled={loading}>
                {loading ? 'Sending…' : 'Send reset code'}
              </button>
              <div className="campus-card-footer">
                <button
                  type="button"
                  className="campus-link-btn"
                  onClick={() => switchMode('signin')}
                >
                  Back to Sign in
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot-confirm' && (
            <form onSubmit={handleConfirmReset} className="campus-form">
              <div className="campus-field">
                <label htmlFor="reset-code">Reset code</label>
                <input
                  id="reset-code"
                  type="text"
                  value={code}
                  onChange={(e) => { setCode(e.target.value); setError(''); }}
                  required
                />
              </div>
              <div className="campus-field">
                <label htmlFor="reset-new-pw">New password</label>
                <input
                  id="reset-new-pw"
                  type="password"
                  placeholder="At least 8 characters"
                  value={newPassword}
                  onChange={(e) => { setNewPassword(e.target.value); setError(''); }}
                  required
                />
              </div>
              <button type="submit" className="campus-submit-btn" disabled={loading}>
                {loading ? 'Resetting…' : 'Reset password'}
              </button>
            </form>
          )}

          {mode === 'verify' && (
            <form onSubmit={handleVerifySignUp} className="campus-form">
              <div className="campus-field">
                <label htmlFor="verify-code">Verification code</label>
                <input
                  id="verify-code"
                  type="text"
                  value={code}
                  onChange={(e) => { setCode(e.target.value); setError(''); }}
                  required
                />
              </div>
              <button type="submit" className="campus-submit-btn" disabled={loading}>
                {loading ? 'Verifying…' : 'Verify & Continue'}
              </button>
            </form>
          )}
        </div>
      </main>

      {/* Bottom Footer */}
      <footer className="campus-footer">
        <div>© 2026 Lost &amp; Found. All rights reserved.</div>
        <div>
          Developed by <span className="campus-footer-author">Akash P</span> (3rd Year CSE)
        </div>
      </footer>
    </div>
  );
}

export default AuthPage;
