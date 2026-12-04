export const DISCLAIMER_KEY = 'roamlet:disclaimer:v2';

export const LEGAL_DOCUMENTS = [
  { title: 'Terms of use', path: '/legal/terms.html' },
  { title: 'Privacy policy', path: '/legal/privacy.html' },
] as const;

export function legalDocumentHref(path: string, language: string): string {
  return `${path}#${language === 'ru' ? 'ru' : 'en'}`;
}

export function isDisclaimerAcknowledged(): boolean {
  try {
    return localStorage.getItem(DISCLAIMER_KEY) === 'acknowledged';
  } catch {
    return false;
  }
}

export function saveDisclaimerAcknowledgement(): boolean {
  try {
    localStorage.setItem(DISCLAIMER_KEY, 'acknowledged');
    return true;
  } catch {
    return false;
  }
}
