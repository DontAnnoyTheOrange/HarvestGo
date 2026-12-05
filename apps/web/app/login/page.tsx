import type { Metadata } from 'next';
import Image from 'next/image';
import { LoginForm } from '@/components/LoginForm';

export const metadata: Metadata = { title: 'Sign in | HarvestGo' };

export default function LoginPage() {
  return (
    <main className="login-page">
      <section className="login-brand" aria-label="HarvestGo for Kabutihan Farm">
        <div className="login-brand__image-frame" aria-hidden="true">
          <Image src="/kabutihanfarm.jpg" alt="" fill priority sizes="(max-width: 767px) 126vw, 70.56vw" className="login-brand__image" />
        </div>
        <div className="login-brand__shade" aria-hidden="true" />
        <div className="login-brand__topmark">
          <Image src="/icon.svg" alt="" width={34} height={34} className="login-brand__logo" />
          <span>HarvestGo</span>
        </div>
        <div className="login-brand__content">
          <h1 className="login-brand__name"><span>Harvest</span><span>Go</span></h1>
          <div className="login-brand__farm"><span />FOR KABUTIHAN FARM<span /></div>
          <p className="login-brand__description">Record harvests, sales and seminars as they happen.</p>
        </div>
        <p className="login-brand__copyright">© 2026 HarvestGo. All rights reserved.</p>
      </section>

      <section className="login-panel" aria-labelledby="login-heading">
        <div className="login-panel__content">
          <header className="login-panel__header">
            <h2 id="login-heading">Sign in</h2>
            <p>Access your HarvestGo account</p>
          </header>
          <LoginForm />
          <p className="login-panel__help"><span>Forgot your password?</span> Contact your General Manager to reset it.</p>
          <div className="login-panel__divider" aria-hidden="true">
            <span />
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M12 20V11m0 4c0-4.5-3.2-7-8-7 0 4.5 2.5 7 8 7Zm0-1c0-3.5 2.5-6 7-6 0 3.8-2.2 6-7 6Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span />
          </div>
        </div>
      </section>
    </main>
  );
}
