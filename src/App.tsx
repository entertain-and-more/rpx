import { useCallback, useEffect, useState } from 'react';
import { GmConsolePage } from './pages/GmConsolePage';
import { StagePage } from './pages/StagePage';
import { MobileCompanionPage } from './pages/MobileCompanionPage';
import { useLang } from './i18n';

export default function App() {
  // Re-renders the whole tree on a language change without remounting it.
  useLang();
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath === window.location.pathname) return;
    window.history.pushState({}, '', nextPath);
    setPathname(nextPath);
  }, []);

  if (pathname.startsWith('/stage')) {
    return <StagePage onNavigate={navigate} />;
  }

  if (pathname.startsWith('/play')) {
    return <MobileCompanionPage onNavigate={navigate} />;
  }

  return <GmConsolePage onNavigate={navigate} />;
}
