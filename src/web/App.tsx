import { useEffect, useState } from 'react';
import { AccountPanel, DeleteAccount, SignInLink } from './components/Account';
import { Loading } from './components/Loading';
import { AccountProvider, useAccount } from './data/account';
import { StoreProvider, useStore } from './data/store';
import { AllStories } from './pages/AllStories';
import { Archive } from './pages/Archive';
import { Favorites } from './pages/Favorites';
import { Onboarding } from './pages/Onboarding';
import { Privacy } from './pages/Privacy';
import { Settings } from './pages/Settings';
import { Sources } from './pages/Sources';
import { Today } from './pages/Today';

function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash.replace(/^#/, '') || '/';
}

type Page = 'archive' | 'favorites' | 'sources' | 'settings' | 'onboarding' | 'privacy';
type Route = { page: 'today' } | { page: 'digest'; date: string } | { page: 'all'; date?: string } | { page: Page };
const PAGES: Page[] = ['archive', 'favorites', 'sources', 'settings', 'onboarding', 'privacy'];

function match(path: string): Route | null {
  if (path === '/') return { page: 'today' };
  if (path === '/all') return { page: 'all' };
  const a = path.match(/^\/d\/(\d{4}-\d{2}-\d{2})\/all$/);
  if (a) return { page: 'all', date: a[1]! };
  const d = path.match(/^\/d\/(\d{4}-\d{2}-\d{2})$/);
  if (d) return { page: 'digest', date: d[1]! };
  const p = path.slice(1) as Page;
  return PAGES.includes(p) ? { page: p } : null;
}

const NAV = [
  ['#/', 'Today'],
  ['#/archive', 'Archive'],
  ['#/favorites', 'Favorites'],
  ['#/sources', 'Sources'],
  ['#/settings', 'Settings'],
] as const;

function Shell() {
  const path = useHash();
  const { state } = useStore();
  const { ready } = useAccount();
  const route = match(path);
  const isCurrent = (href: string) => href === '#' + path
    || (href === '#/archive' && (route?.page === 'digest' || (route?.page === 'all' && !!route.date)))
    || (href === '#/' && route?.page === 'all' && !route.date);
  // Until onboarding is finished, only Onboarding and Privacy are reachable (and nothing talks to the backend).
  const gated = !state.onboarded && route?.page !== 'privacy';
  useEffect(() => {
    if (gated && route?.page !== 'onboarding') window.location.hash = '#/onboarding';
  }, [gated, route?.page]);

  return (
    <div className="flex min-h-screen flex-col bg-paper text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <nav aria-disabled={gated || undefined} className="mx-auto flex max-w-3xl flex-wrap justify-center gap-x-3 gap-y-2 px-4 pt-6 text-[0.75rem] uppercase tracking-[0.05em] sm:px-6 sm:text-xs sm:gap-x-6 sm:tracking-[0.18em]">
        {NAV.map(([href, label]) => gated ? (
          <span key={href} className="text-neutral-400 dark:text-neutral-600">{label}</span>
        ) : (
          <a key={href} href={href} aria-current={isCurrent(href) ? 'page' : undefined} className={`transition-colors hover:text-neutral-900 dark:hover:text-neutral-100 ${isCurrent(href) ? 'font-semibold text-neutral-900 dark:text-neutral-100' : 'text-neutral-500'}`}>
            {label}
          </a>
        ))}
      </nav>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 leading-relaxed sm:px-6">
        {!ready ? (
          <Loading />
        ) : !route ? (
          <p>Not found.</p>
        ) : gated ? (
          <Onboarding onFinish={() => { window.location.hash = '#/'; }} signIn={<SignInLink />} />
        ) : route.page === 'today' ? (
          <Today />
        ) : route.page === 'digest' ? (
          <Today date={route.date} />
        ) : route.page === 'all' ? (
          <AllStories date={route.date} />
        ) : route.page === 'archive' ? (
          <Archive />
        ) : route.page === 'favorites' ? (
          <Favorites />
        ) : route.page === 'sources' ? (
          <Sources />
        ) : route.page === 'settings' ? (
          <Settings account={<AccountPanel />} />
        ) : route.page === 'privacy' ? (
          <Privacy deleteAccount={<DeleteAccount />} />
        ) : (
          <Onboarding onFinish={() => { window.location.hash = '#/'; }} />
        )}
      </main>
      <footer className="mx-auto w-full max-w-3xl px-4 pb-8 text-center text-xs text-neutral-500 sm:px-6">
        <p className="border-t border-neutral-200 pt-6 dark:border-neutral-800">© {new Date().getFullYear()} The Daily Diff · <a href="#/privacy" className="underline decoration-neutral-400 underline-offset-2 hover:text-neutral-900 dark:hover:text-neutral-100">Privacy</a></p>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <StoreProvider>
      <AccountProvider>
        <Shell />
      </AccountProvider>
    </StoreProvider>
  );
}
