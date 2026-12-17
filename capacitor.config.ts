import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sbmp.arrowpuzzle',
  appName: 'Arrow Puzzle',
  webDir: 'dist',
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_arrow',
      iconColor: '#3B5BDB',
    },
  },
};

export default config;
