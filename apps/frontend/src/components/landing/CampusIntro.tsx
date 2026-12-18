'use client';

import LoadingScreen from '../ui/loading-screen';
import { useEffect, useState } from 'react';

export default function CampusIntro() {
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    // The CSS animation can finish before hydration on slow connections.
    const timer = window.setTimeout(() => setFinished(true), 2000);
    return () => window.clearTimeout(timer);
  }, []);

  if (finished) return null;

  return <LoadingScreen onSkip={() => setFinished(true)} />;
}
