import { useEffect, useState } from 'react';
import { Dashboard } from './pages/Dashboard.jsx';
import { SharedCallSheet } from './pages/SharedCallSheet.jsx';
import { extractShareTokenFromHash } from './utils/shareUtils.js';

function getCurrentHash() {
  return typeof window !== 'undefined' ? window.location.hash : '';
}

export function App() {
  const [hash, setHash] = useState(getCurrentHash);

  useEffect(() => {
    const handleHashChange = () => {
      setHash(getCurrentHash());
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const shareToken = extractShareTokenFromHash(hash);
  const isShareRoute = shareToken !== null;

  return (
    <>
      <a href="#main-content" className="skip-to-content no-print">
        Skip to content
      </a>
      {isShareRoute ? (
        <SharedCallSheet hashToken={shareToken} />
      ) : (
        <Dashboard />
      )}
    </>
  );
}

export default App;
