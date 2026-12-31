import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Receipt,
  ShieldCheck,
  Store,
  TrendingUp,
  User,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { Button } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import {
  mapAuthErrorMessage,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../services/authService';

type AuthTab = 'signin' | 'signup';

export const AuthPage: React.FC = () => {
  const { authError } = useAuth();
  const [activeTab, setActiveTab] = useState<AuthTab>('signin');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [shopName, setShopName] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      setErrorMsg(mapAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!email.trim()) {
      setErrorMsg('Please enter your email address to receive password reset instructions.');
      return;
    }

    setBusy(true);
    try {
      await requestPasswordReset(email.trim());
      setStatusMsg(
        `Password reset instructions have been sent to ${email.trim()}. Check your inbox.`
      );
    } catch (error) {
      setErrorMsg(mapAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!email.trim()) {
      setErrorMsg('Please enter your email address.');
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    setBusy(true);
    try {
      if (activeTab === 'signup') {
        await signUpWithEmail({
          email: email.trim(),
          password,
          displayName: displayName.trim() || 'Shopkeeper',
          shopName: shopName.trim() || 'My Kirana Store',
        });
      } else {
        await signInWithEmail({ email: email.trim(), password });
      }
    } catch (error) {
      setErrorMsg(mapAuthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="account-screen min-h-screen bg-[var(--color-bg)] text-[var(--color-text-primary)] flex flex-col justify-between">
      {/* Top Brand Header */}
      <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)] px-6 sm:px-10 py-3.5 flex items-center justify-between">
        <BrandLogo variant="dark" size="md" />
        <span className="text-xs font-semibold text-[var(--color-text-secondary)] hidden sm:inline-block">
          Cloud Retail Workspace
        </span>
      </header>

      {/* Main Two-Panel Layout */}
      <main className="flex-1 max-w-[1120px] w-full mx-auto px-4 sm:px-8 py-8 sm:py-12 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left Panel: Brand Proposition & Value */}
          <div className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-10 rounded-2xl bg-white border border-[var(--color-border)] shadow-xs space-y-8">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--color-primary-subtle)] text-[var(--color-primary)] text-xs font-semibold border border-[var(--color-primary-border)]">
                <Store className="w-3.5 h-3.5" />
                <span>Designed for Indian Kirana Shopkeepers</span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--color-text-primary)] leading-tight">
                Your shop. Your numbers. Under control.
              </h1>

              <p className="text-sm sm:text-base text-[var(--color-text-secondary)] leading-relaxed">
                Bill customers, track stock, record expenses, and understand your profit in one
                simple workspace.
              </p>
            </div>

            {/* Three Essential Benefits */}
            <div className="space-y-4 pt-2">
              <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[var(--color-bg-subtle)] border border-[var(--color-border-subtle)]">
                <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] flex items-center justify-center shrink-0 mt-0.5 border border-[var(--color-primary-border)]">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--color-text-primary)]">
                    Fast Counter Billing &amp; WhatsApp Receipts
                  </div>
                  <div className="text-xs text-[var(--color-text-secondary)] mt-0.5 leading-relaxed">
                    Ring up sales in seconds with Cash, UPI, and Card. Deliver professional digital
                    receipts directly to customer WhatsApp.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[var(--color-bg-subtle)] border border-[var(--color-border-subtle)]">
                <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] flex items-center justify-center shrink-0 mt-0.5 border border-[var(--color-primary-border)]">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--color-text-primary)]">
                    Accurate Stock &amp; Decimal Margin Tracking
                  </div>
                  <div className="text-xs text-[var(--color-text-secondary)] mt-0.5 leading-relaxed">
                    Supports fractional units for loose groceries (kg, litre) and units (piece,
                    packet). Instant alerts whenever stock drops below minimum.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[var(--color-bg-subtle)] border border-[var(--color-border-subtle)]">
                <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] flex items-center justify-center shrink-0 mt-0.5 border border-[var(--color-primary-border)]">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--color-text-primary)]">
                    True Daily &amp; Monthly Net Profit Ledger
                  </div>
                  <div className="text-xs text-[var(--color-text-secondary)] mt-0.5 leading-relaxed">
                    Know your actual take-home earnings by subtracting cost of goods (COGS) and shop
                    operating expenses from total revenue.
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--color-border)] flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span>Real-time Google Cloud Firestore synchronization</span>
            </div>
          </div>

          {/* Right Panel: Authentication Form */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl shadow-xs overflow-hidden">
              {showForgotPassword ? (
                /* In-line Forgot Password View */
                <div className="p-6 sm:p-8 space-y-5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgotPassword(false);
                      setErrorMsg(null);
                      setStatusMsg(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Sign In
                  </button>

                  <div>
                    <h2 className="text-lg font-bold text-[var(--color-text-primary)]">
                      Reset Your Password
                    </h2>
                    <p className="text-xs text-[var(--color-text-secondary)] mt-1">
                      Enter the email address associated with your shopkeeper account and we'll send
                      you a secure reset link.
                    </p>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] text-xs text-[var(--color-danger)] flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {statusMsg && (
                    <div
                      role="status"
                      className="p-3 rounded-lg border border-[var(--color-primary-border)] bg-[var(--color-primary-subtle)] text-xs text-[var(--color-primary)] flex items-start gap-2.5"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{statusMsg}</span>
                    </div>
                  )}

                  <form onSubmit={handlePasswordResetSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="reset-email"
                        className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1.5"
                      >
                        Email Address <span className="text-[var(--color-danger)]">*</span>
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[var(--color-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="reset-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="shopkeeper@example.com"
                          className="w-full pl-9 pr-3.5 py-2.5 text-xs sm:text-sm bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-text-primary)]"
                        />
                      </div>
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      fullWidth
                      disabled={busy}
                    >
                      {busy ? 'Sending Instructions...' : 'Send Password Reset Email'}
                    </Button>
                  </form>
                </div>
              ) : (
                /* Primary Sign In / Create Account Tabs */
                <div>
                  {/* Two Primary Tabs */}
                  <div className="grid grid-cols-2 border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)]">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('signin');
                        setErrorMsg(null);
                        setStatusMsg(null);
                      }}
                      className={`py-3.5 text-center text-xs sm:text-sm font-semibold transition-colors cursor-pointer border-b-2 ${
                        activeTab === 'signin'
                          ? 'border-[var(--color-primary)] bg-[var(--color-surface)] text-[var(--color-primary)] font-bold'
                          : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('signup');
                        setErrorMsg(null);
                        setStatusMsg(null);
                      }}
                      className={`py-3.5 text-center text-xs sm:text-sm font-semibold transition-colors cursor-pointer border-b-2 ${
                        activeTab === 'signup'
                          ? 'border-[var(--color-primary)] bg-[var(--color-surface)] text-[var(--color-primary)] font-bold'
                          : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>

                  <div className="p-6 sm:p-8 space-y-5">
                    {/* Google Sign In */}
                    <div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        fullWidth
                        onClick={handleGoogleSignIn}
                        disabled={busy}
                        className="gap-2.5"
                      >
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                          />
                        </svg>
                        <span>{busy ? 'Connecting to Google...' : 'Continue with Google'}</span>
                      </Button>

                      <div className="relative flex items-center py-4">
                        <div className="flex-grow border-t border-[var(--color-border)]" />
                        <span className="shrink-0 px-3 text-[11px] font-medium text-[var(--color-text-muted)] uppercase tracking-wider">
                          or continue with email
                        </span>
                        <div className="flex-grow border-t border-[var(--color-border)]" />
                      </div>
                    </div>

                    {(errorMsg || authError) && (
                      <div
                        role="alert"
                        className="p-3 rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] text-xs text-[var(--color-danger)] flex items-start gap-2.5"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{errorMsg || authError}</span>
                      </div>
                    )}

                    {statusMsg && (
                      <div
                        role="status"
                        className="p-3 rounded-lg border border-[var(--color-primary-border)] bg-[var(--color-primary-subtle)] text-xs text-[var(--color-primary)] flex items-start gap-2.5"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{statusMsg}</span>
                      </div>
                    )}

                    <form onSubmit={handleAuthSubmit} className="space-y-4">
                      {activeTab === 'signup' && (
                        <>
                          <div>
                            <label
                              htmlFor="signup-shop-name"
                              className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1.5"
                            >
                              Shop Name <span className="text-[var(--color-danger)]">*</span>
                            </label>
                            <div className="relative">
                              <Store className="w-4 h-4 text-[var(--color-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                id="signup-shop-name"
                                type="text"
                                required
                                value={shopName}
                                onChange={(e) => setShopName(e.target.value)}
                                placeholder="e.g. Sharma Kirana General Store"
                                maxLength={80}
                                className="w-full pl-9 pr-3.5 py-2.5 text-xs sm:text-sm bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-text-primary)]"
                              />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="signup-owner-name"
                              className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1.5"
                            >
                              Proprietor / Owner Name <span className="text-[var(--color-danger)]">*</span>
                            </label>
                            <div className="relative">
                              <User className="w-4 h-4 text-[var(--color-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                id="signup-owner-name"
                                type="text"
                                required
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                placeholder="e.g. Rajesh Sharma"
                                maxLength={120}
                                className="w-full pl-9 pr-3.5 py-2.5 text-xs sm:text-sm bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-text-primary)]"
                              />
                            </div>
                          </div>
                        </>
                      )}

                      <div>
                        <label
                          htmlFor="auth-email-input"
                          className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1.5"
                        >
                          Email Address <span className="text-[var(--color-danger)]">*</span>
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[var(--color-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="auth-email-input"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="shopkeeper@example.com"
                            className="w-full pl-9 pr-3.5 py-2.5 text-xs sm:text-sm bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-text-primary)]"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="auth-password-input"
                            className="block text-xs font-semibold text-[var(--color-text-primary)]"
                          >
                            Password <span className="text-[var(--color-danger)]">*</span>
                          </label>
                          {activeTab === 'signin' && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowForgotPassword(true);
                                setErrorMsg(null);
                                setStatusMsg(null);
                              }}
                              className="text-xs font-semibold text-[var(--color-primary)] hover:underline cursor-pointer"
                            >
                              Forgot password?
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-[var(--color-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="auth-password-input"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className="w-full pl-9 pr-10 py-2.5 text-xs sm:text-sm bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg focus:outline-none focus:border-[var(--color-primary)] text-[var(--color-text-primary)]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] cursor-pointer"
                          >
                            {showPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <Button
                        type="submit"
                        variant="primary"
                        size="md"
                        fullWidth
                        disabled={busy}
                      >
                        {busy
                          ? 'Please wait...'
                          : activeTab === 'signin'
                            ? 'Sign In to Your Shop'
                            : 'Create Shopkeeper Account'}
                      </Button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface)] px-6 sm:px-10 py-3.5 text-xs text-[var(--color-text-muted)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BrandLogo variant="dark" size="sm" showSubtitle={false} />
          <span>· Retail &amp; Ledger Management</span>
        </div>
        <div>Protected by Firebase Authentication &amp; Cloud Firestore</div>
      </footer>
    </div>
  );
};
