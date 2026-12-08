import type { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';

const config: CapacitorConfig = {
  appId: 'com.oneidea.memori',
  appName: 'Memori',
  webDir: 'public',
  server: {
    url: 'https://memori-seven.vercel.app',
    cleartext: true,
  },
  plugins: {
    Keyboard: {
      resize: KeyboardResize.None,
    },
  },
};

export default config;
