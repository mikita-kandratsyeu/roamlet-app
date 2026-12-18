import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Compass,
  FileText,
  Info,
  Mountain,
  Route,
  ShieldCheck,
} from 'lucide-react';
import { Dialog } from './Dialog';
import { LEGAL_DOCUMENTS, legalDocumentHref } from '../domain/disclaimer';
import type { OnboardingStage } from '../hooks/useOnboarding';
import { Button } from './ui/button';
import './OnboardingDialog.css';

const routePath = 'M42 139 C75 153 91 113 128 116 S152 143 176 124 S195 54 237 63 S274 85 318 38';
const stops = [
  [42, 139],
  [128, 116],
  [237, 63],
  [318, 38],
];

export function OnboardingDialog({
  stage,
  onAcknowledge,
  onClose,
}: {
  stage: OnboardingStage;
  onAcknowledge: () => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [index, setIndex] = useState(0);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyRead, setPrivacyRead] = useState(false);
  const next = useRef<HTMLButtonElement>(null);
  const steps = [
    {
      icon: Compass,
      title: t('Find your next route'),
      description: t(
        'Choose Cycling or Hiking. Click the map or enter coordinates to add a start and finish. Use Add a stop to shape the route along the way.',
      ),
    },
    {
      icon: Route,
      title: t('Choose how to plan'),
      description: t(
        'Online, use Calculate route to follow roads and paths or choose Round trip to return to the start. With Manual drawing, connect points directly by coordinates, even offline.',
      ),
    },
    {
      icon: Mountain,
      title: t('Know what to expect'),
      description: t(
        'Check distance and available elevation data. Adjust pace and stops in Personal time. Set a departure in Route schedule, then load a forecast under Weather along the route when online.',
      ),
    },
    {
      icon: Bookmark,
      title: t('Keep your routes close'),
      description: t(
        'Select Save route to keep it in My routes on this device. Import or export individual routes as GPX, even offline. Find optional backups and calendar integrations under Connections.',
      ),
    },
  ];
  const safety = stage !== 'tour';
  const waiting = stage === 'waiting';
  const canContinue = !waiting && (!safety || (termsAccepted && privacyRead));
  const { icon, title, description } = steps[index];
  const Icon = safety ? ShieldCheck : icon;
  const last = index === steps.length - 1;
  const heading = t('Before you plan');

  return (
    <Dialog
      title={safety ? heading : t('Welcome to Roamlet')}
      compact
      contentClassName="onboarding-dialog"
      dismissible={!safety}
      onClose={onClose}
      initialFocusRef={next}
      footer={
        <div className="onboarding-actions">
          {!safety && (
            <Button className="onboarding-skip" variant="ghost" onClick={onClose}>
              {t('Skip tour')}
            </Button>
          )}
          <div className="onboarding-step-actions">
            {!safety && index > 0 && (
              <Button
                className="onboarding-back"
                variant="outline"
                size="icon"
                aria-label={t('Previous step')}
                onClick={() => {
                  if (index === 1) next.current?.focus();
                  setIndex(index - 1);
                }}
              >
                <ArrowLeft aria-hidden="true" />
              </Button>
            )}
            <Button
              ref={next}
              className="onboarding-primary"
              aria-disabled={!canContinue || undefined}
              aria-busy={waiting || undefined}
              onClick={() => {
                if (!canContinue) return;
                if (safety) onAcknowledge();
                else if (last) onClose();
                else setIndex(index + 1);
              }}
            >
              <span className="onboarding-primary-label">
                {waiting
                  ? t('Checking for a saved draft…')
                  : safety
                    ? t('Continue to Roamlet')
                    : last
                      ? t('Start planning')
                      : t('Next step')}
              </span>
              <span className="onboarding-primary-icon" aria-hidden="true">
                <ArrowRight />
              </span>
            </Button>
          </div>
        </div>
      }
    >
      <div className={`onboarding-story${safety ? ' onboarding-story-safety' : ''}`}>
        <div
          className="onboarding-art"
          data-scene={safety ? 'safety' : index}
          aria-hidden="true"
          key={safety ? 'safety' : index}
        >
          <svg viewBox="0 0 360 176" fill="none">
            <path
              className="onboarding-water"
              d="M-12 161 Q83 178 110 132T228 100Q305 130 370 21"
            />
            <g className="onboarding-contours">
              <path d="M-30 122 Q58 150 97 73T198 32Q264 68 322-20" />
              <path d="M-29 105 Q53 134 86 59T196 17Q259 47 299-20" />
              <path d="M-22 86 Q45 119 73 47T190 2Q251 30 280-18" />
              <path d="M-23 67 Q39 98 60 37T174-11" />
              <path d="M118 194 Q142 149 195 164T278 119Q296 61 384 85" />
              <path d="M146 195 Q161 166 207 178T292 125Q312 76 380 101" />
              <path d="M183 197 Q216 180 248 191T307 131Q329 87 383 117" />
              <path d="M278 202 Q312 167 324 137T381 133" />
            </g>
            <path className="onboarding-route-guide" d={routePath} />
            {!safety && <path className="onboarding-route" d={routePath} pathLength={100} />}
            {stops.map(([x, y], stop) => (
              <circle
                key={x}
                className={
                  !safety && stop === index ? 'onboarding-stop current' : 'onboarding-stop'
                }
                cx={x}
                cy={y}
                r={!safety && stop === index ? 7 : 4}
              />
            ))}
          </svg>
          <span className="onboarding-art-brand">
            <Compass size={17} /> Roamlet
          </span>
          <div className="onboarding-art-preview">
            <span className="onboarding-art-icon">
              <Icon size={22} />
            </span>
            {!safety && index === 0 && <span>{t('Route planner')}</span>}
            {!safety && index === 1 && <span>{t('Round trip')}</span>}
            {!safety && index === 2 && (
              <svg viewBox="0 0 90 28" className="onboarding-profile" fill="none">
                <path
                  d="M0 26 12 20 20 22 36 10 44 13 60 2 73 16 90 24"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
            )}
            {!safety && index === 3 && (
              <span className="onboarding-gpx">
                <FileText size={16} /> GPX
              </span>
            )}
            {safety && <span>{t('Route planner')}</span>}
          </div>
        </div>
        <div className="onboarding-copy" aria-live="polite" aria-atomic="true">
          {safety ? (
            <div>
              <h3>{t('Plan with care')}</h3>
              <aside className="onboarding-notice" role="note">
                <Info size={19} aria-hidden="true" />
                <p>
                  {t(
                    'Routes do not guarantee safety or access. Check restrictions, weather and trail conditions yourself. Travel times and elevations are approximate. Full details are available in Help.',
                  )}
                </p>
              </aside>
              <div className="onboarding-legal">
                <p className="onboarding-map-disclosure">
                  {t(
                    'Loading the online map shares your IP address and the requested map area with the map provider.',
                  )}
                </p>
                <div className="onboarding-legal-links">
                  {LEGAL_DOCUMENTS.map(({ title, path }) => (
                    <a
                      key={path}
                      href={legalDocumentHref(path, i18n.language)}
                      target="_blank"
                      rel="noopener"
                    >
                      <span>{t(title)}</span>
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </a>
                  ))}
                </div>
                <label className="onboarding-consent">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    disabled={waiting}
                    onChange={(event) => setTermsAccepted(event.target.checked)}
                  />
                  <span>{t('I have read and accept the Terms of use.')}</span>
                </label>
                <label className="onboarding-consent">
                  <input
                    type="checkbox"
                    checked={privacyRead}
                    disabled={waiting}
                    onChange={(event) => setPrivacyRead(event.target.checked)}
                  />
                  <span>{t('I have read the Privacy policy.')}</span>
                </label>
              </div>
            </div>
          ) : (
            <div className="onboarding-slide" key={index}>
              <div className="onboarding-progress" aria-hidden="true">
                {steps.map((step, stepIndex) => (
                  <span key={step.title} data-reached={stepIndex <= index} />
                ))}
              </div>
              <p className="onboarding-count">
                {t('Step {{step}} of {{total}}', { step: index + 1, total: steps.length })}
              </p>
              <h3>{title}</h3>
              <p>{description}</p>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
