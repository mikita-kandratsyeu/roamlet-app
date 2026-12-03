import { defineConfig } from '@playwright/test';
import config from './playwright.offline.config';

const origin = 'http://127.0.0.1:4195';
export default defineConfig({
  ...config,
  use: {
    ...config.use,
    baseURL: origin,
    storageState: {
      cookies: [],
      origins: [{ origin, localStorage: [
        { name: 'roamlet:disclaimer:v1', value: 'acknowledged' },
        { name: 'roamlet:onboarding:v1', value: 'seen' },
      ] }],
    },
  },
  webServer: {
    ...config.webServer,
    command: 'yarn build && yarn preview --port 4195 --strictPort',
    url: origin,
  },
});
