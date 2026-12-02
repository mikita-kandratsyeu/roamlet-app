import { useState } from 'react';
import { isDisclaimerAcknowledged, saveDisclaimerAcknowledgement } from '../domain/disclaimer';

export const ONBOARDING_KEY = 'roamlet:onboarding:v1';
export type OnboardingStage = 'safety' | 'waiting' | 'tour';

function hasSeenOnboarding() {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === 'seen';
  } catch {
    return false;
  }
}

export function useOnboarding(draftChecked: boolean, blocked: boolean) {
  const [acknowledged, setAcknowledged] = useState(isDisclaimerAcknowledged);
  const [acknowledgedHere, setAcknowledgedHere] = useState(false);
  const [acknowledgementError, setAcknowledgementError] = useState(false);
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

  const stage: OnboardingStage | null = !acknowledged
    ? 'safety'
    : !draftChecked && acknowledgedHere && !seen
      ? 'waiting'
      : draftChecked && !blocked && (!seen || replaying)
        ? 'tour'
        : null;

  return {
    stage,
    acknowledged,
    acknowledge: () => {
      setAcknowledgementError(!saveDisclaimerAcknowledgement());
      setAcknowledgedHere(true);
      setAcknowledged(true);
    },
    acknowledgementError,
    dismissAcknowledgementError: () => setAcknowledgementError(false),
    replay: () => setReplaying(true),
    dismiss,
    storageError,
    dismissStorageError: () => setStorageError(false),
  };
}
