import { useState } from 'react';

export const ONBOARDING_KEY = 'roamlet:onboarding:v1';

function hasSeenOnboarding() {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === 'seen';
  } catch {
    return false;
  }
}

export function useOnboarding(ready: boolean) {
  const [seen, setSeen] = useState(hasSeenOnboarding);
  const [replaying, setReplaying] = useState(false);
  const [storageError, setStorageError] = useState(false);

  function dismiss() {
    setReplaying(false);
    if (seen) return;
    try {
      localStorage.setItem(ONBOARDING_KEY, 'seen');
    } catch {
      setStorageError(true);
    }
    setSeen(true);
  }

  return {
    open: ready && (!seen || replaying),
    replay: () => setReplaying(true),
    dismiss,
    storageError,
    dismissStorageError: () => setStorageError(false),
  };
}
