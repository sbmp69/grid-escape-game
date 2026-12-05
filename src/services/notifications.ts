import { LocalNotifications } from '@capacitor/local-notifications';

class NotificationService {
  public async initDailyReminders(): Promise<void> {
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return;

      // Cancel previous schedules so we don't duplicate on app restart
      await LocalNotifications.cancel({
        notifications: [{ id: 101 }, { id: 102 }, { id: 103 }],
      });

      await LocalNotifications.schedule({
        notifications: [
          {
            id: 101,
            title: '⚡ Daily Streak Ready!',
            body: 'Claim your daily Coins & Gems in Circuit Escape before your streak resets.',
            schedule: { on: { hour: 9, minute: 0 }, repeats: true },
          },
          {
            id: 102,
            title: '🧩 Quick Brain Break',
            body: 'A new shaped arrow maze is waiting. Can you clear it without losing a heart?',
            schedule: { on: { hour: 14, minute: 30 }, repeats: true },
          },
          {
            id: 103,
            title: '🔥 Hearts Full — Play Now!',
            body: 'Your 5 lives are recharged. Push for the next Circuit Vault milestone!',
            schedule: { on: { hour: 20, minute: 30 }, repeats: true },
          },
        ],
      });
    } catch {
      // Ignore on web browsers where native notifications aren't supported
    }
  }
}

export const notifications = new NotificationService();
