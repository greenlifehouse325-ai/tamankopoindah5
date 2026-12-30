import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAdmin } from '../lib/admin-context';
import { formatCountdown, useCountdown } from '../lib/use-countdown';

function StepItem({ number, text, active }: { number: number; text: string; active: boolean }) {
  return (
    <div
      className={`flex items-center gap-3.5 rounded-2xl px-4 py-3.5 text-sm font-medium transition-all duration-300 ${
        active
          ? 'border border-white bg-white text-tki-ink shadow-lg'
          : 'bg-tki-ink/80 text-white/90 backdrop-blur-md'
      }`}
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
          active ? 'bg-tki-accent text-white' : 'bg-white/12 text-white/60'
        }`}
      >
        {number}
      </span>
      <span className="truncate">{text}</span>
    </div>
  );
}

export function LoginPage() {
  const { login, isDark, toggleTheme, showToast } = useAdmin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const waitSec = useCountdown(retryAt);

  const activePhase = submitting ? 3 : email.trim() || password ? 2 : 1;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setStatusMsg({ type: 'error', text: 'Email dan kata sandi wajib diisi.' });
      return;
    }
    setStatusMsg(null);
    setSubmitting(true);
    const res = await login(email, password);
    setSubmitting(false);

    if (!res.ok) {
      if (res.retryAfterSeconds && res.retryAfterSeconds > 0) {
        setRetryAt(Date.now() + res.retryAfterSeconds * 1000);
      }
      setStatusMsg({ type: 'error', text: res.error ?? 'Kredensial tidak valid.' });
      return;
    }
    setRetryAt(null);
    setStatusMsg({ type: 'success', text: 'Sesi aman berhasil dibuat. Membuka workspace...' });
    showToast('Selamat datang di Dashboard Taman Kopo Indah.');
  };

  return (
    <main
      className={`tki-canvas-bg flex min-h-[100dvh] w-full flex-col items-center justify-center p-3 font-sans antialiased sm:p-4 lg:h-screen lg:flex-row lg:overflow-hidden ${
        isDark ? 'dark text-[#eceef1]' : 'text-[#17191c]'
      }`}
    >
      {/* Left Visual Showcase: adapted from Marhas split-screen AuthPage */}
      <section className="relative hidden h-full w-[52%] flex-col items-center justify-end overflow-hidden rounded-[28px] px-12 pb-20 shadow-2xl lg:flex">
        <img
          src="/images/hero-tki.webp"
          alt="Kawasan Taman Kopo Indah Bandung Selatan"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0a0b0d]/95 via-[#111315]/55 to-[#0a0b0d]/25"
        />
        <div className="relative z-10 w-full max-w-xs space-y-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-sm">
              <img src="/images/tki-mark.webp" alt="TKI V" className="h-5 w-5 object-contain" />
            </div>
            <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-white">
              Taman Kopo Indah
            </span>
          </div>
          <div className="space-y-2">
            <h1 className="font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight text-white">
              Portal Kendali
            </h1>
            <p className="text-sm leading-relaxed text-white/75">
              Kelola katalog rumah, berita, foto, tur 3D, dan pesan pengunjung dari satu tempat.
            </p>
          </div>
          <div className="space-y-3">
            <StepItem number={1} text="Masukkan email & kata sandi" active={activePhase === 1} />
            <StepItem number={2} text="Memeriksa akses admin" active={activePhase === 2} />
            <StepItem number={3} text="Siap mengelola website" active={activePhase === 3} />
          </div>
        </div>
      </section>

      {/* Right Login Card */}
      <section className="flex w-full flex-1 flex-col items-center justify-center px-6 py-12 lg:px-14">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-tki-rule bg-tki-tint px-3 py-1 text-[11px] font-bold text-tki-accent dark:border-tki-bright/30 dark:bg-tki-bright/15 dark:text-tki-bright">
              <ShieldCheck className="h-3.5 w-3.5" />
              Akses Khusus Admin
            </span>
            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              aria-label="Ganti tema"
              className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition ${
                isDark ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-white text-tki-ink shadow-xs hover:bg-[#e8eaee]'
              }`}
            >
              {isDark ? <Sun key="sun-l" className="animate-theme-icon h-4 w-4" /> : <Moon key="moon-l" className="animate-theme-icon h-4 w-4" />}
            </button>
          </div>

          <h2 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight">
            Masuk Dashboard
          </h2>
          <p className={`mt-2 text-xs leading-relaxed ${isDark ? 'text-zinc-300/70' : 'text-tki-muted'}`}>
            Silakan masuk menggunakan email dan kata sandi admin Anda.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-4">
            <div>
              <label className="block text-xs font-semibold">Email Admin</label>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@tamankopoindah.co.id"
                className={`mt-1.5 w-full rounded-2xl border px-4 py-3 text-sm outline-none transition ${
                  isDark
                    ? 'border-white/12 bg-tki-elev-2 text-white placeholder:text-slate-400/60 focus:border-tki-bright/70'
                    : 'border-slate-300/80 bg-white text-tki-ink placeholder:text-slate-400 focus:border-tki-accent'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold">Kata Sandi</label>
              <div className="relative mt-1.5">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className={`w-full rounded-2xl border px-4 py-3 pr-11 text-sm outline-none transition ${
                    isDark
                      ? 'border-white/12 bg-tki-elev-1 text-white placeholder:text-zinc-300/30 focus:border-tki-bright/60'
                      : 'border-tki-ink/12 bg-white text-tki-ink placeholder:text-[#6b7280]/50 focus:border-tki-accent'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Tampilkan sandi"
                  className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-[#6b7280] hover:text-tki-ink dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {statusMsg && (
              <div
                className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-xs font-medium ${
                  statusMsg.type === 'error'
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200'
                    : 'bg-tki-soft text-tki-accent-3 dark:bg-tki-bright/15 dark:text-tki-bright'
                }`}
              >
                {statusMsg.type === 'error' ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>
                  {statusMsg.text}
                  {retryAt && waitSec > 0 && (
                    <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-rose-600/12 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-800 tabular-nums dark:bg-rose-400/20 dark:text-rose-100">
                      <Clock className="h-3 w-3" />
                      Ulangi dalam {formatCountdown(waitSec)}
                    </span>
                  )}
                  {retryAt && waitSec === 0 && (
                    <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-600/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                      <CheckCircle2 className="h-3 w-3" />
                      Siap dicoba lagi sekarang
                    </span>
                  )}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || waitSec > 0}
              className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-tki-ink text-sm font-bold text-white shadow-[0_10px_24px_rgba(29,36,44,0.2)] transition-colors duration-150 hover:bg-tki-ink-hover disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-tki-ink dark:hover:bg-white"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : waitSec > 0 ? <Clock className="h-4 w-4" /> : null}
              {submitting
                ? 'Memverifikasi...'
                : waitSec > 0
                  ? `Tunggu ${formatCountdown(waitSec)}`
                  : 'Masuk ke Workspace'}
            </button>
          </form>

          <p className="mt-6 text-center text-[11px] text-[#6b7280] dark:text-zinc-400">
            Khusus administrator Taman Kopo Indah.
          </p>
        </div>
      </section>
    </main>
  );
}
