import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Bookmark, Compass, Mountain, Route } from 'lucide-react';
import { Dialog } from './Dialog';
import { Button } from './ui/button';
import './OnboardingDialog.css';

const routePath = 'M42 139 C75 153 91 113 128 116 S152 143 176 124 S195 54 237 63 S274 85 318 38';
const stops = [
  [42, 139],
  [128, 116],
  [237, 63],
  [318, 38],
];

export function OnboardingDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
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
  const { icon: Icon, title, description } = steps[index];
  const last = index === steps.length - 1;

  return (
    <Dialog
      title={t('Welcome to Roamlet')}
      compact
      onClose={onClose}
      initialFocusRef={next}
      footer={
        <div className="onboarding-actions">
          <Button variant="ghost" onClick={onClose}>
            {t('Skip tour')}
          </Button>
          <div className="onboarding-step-actions">
            <Button
              variant="outline"
              aria-label={t('Previous step')}
              disabled={index === 0}
              onClick={() => {
                if (index === 1) next.current?.focus();
                setIndex(index - 1);
              }}
            >
              <ArrowLeft aria-hidden="true" />
            </Button>
            <Button ref={next} onClick={last ? onClose : () => setIndex(index + 1)}>
              {last ? t('Start planning') : t('Next step')}
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      }
    >
      <div className="onboarding-story" key={index}>
        <div className="onboarding-art" aria-hidden="true">
          <svg viewBox="0 0 360 176" fill="none" preserveAspectRatio="xMidYMid slice">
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
            <path className="onboarding-route" d={routePath} pathLength={100} />
            {stops.map(([x, y], stop) => (
              <circle
                key={x}
                className={stop === index ? 'onboarding-stop current' : 'onboarding-stop'}
                cx={x}
                cy={y}
                r={stop === index ? 7 : 4}
              />
            ))}
          </svg>
          <span className="onboarding-art-icon">
            <Icon size={24} />
          </span>
        </div>
        <div className="onboarding-progress" aria-hidden="true">
          {steps.map((step, stepIndex) => (
            <span key={step.title} data-reached={stepIndex <= index} />
          ))}
        </div>
      </div>
      <div className="onboarding-copy" aria-live="polite" aria-atomic="true">
        <p className="onboarding-count">
          {t('Step {{step}} of {{total}}', { step: index + 1, total: steps.length })}
        </p>
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
    </Dialog>
  );
}
