import { useTranslation } from 'react-i18next';
import githubMark from '../assets/github-sign-in.svg';
import googleMark from '../assets/google-sign-in.png';
import { cn } from '../lib/utils';
import { Button } from './ui/button';

export function ConnectorSignInButton({
  provider,
  disabled,
  onClick,
}: {
  provider: 'google' | 'github';
  disabled: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const google = provider === 'google';
  return (
    <Button
      className={cn(
        'min-h-11 w-full gap-2.5 border px-3 text-sm leading-5 shadow-xs',
        google
          ? 'border-[#747775] bg-white text-[#1f1f1f] hover:bg-[#f8faff]'
          : 'border-[#57606a] bg-[#24292f] text-white hover:bg-[#32383f]',
      )}
      disabled={disabled}
      onClick={onClick}
    >
      <img
        src={google ? googleMark : githubMark}
        alt=""
        className="size-4.5 shrink-0 object-contain"
      />
      <span>{t(google ? 'Sign in with Google' : 'Sign in with GitHub')}</span>
    </Button>
  );
}
