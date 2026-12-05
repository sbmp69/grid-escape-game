import { LocalNotifications } from '@capacitor/local-notifications';

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

class NotificationService {
  public async initDailyReminders(): Promise<void> {
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return;

      await LocalNotifications.cancel({
        notifications: [{ id: 101 }, { id: 102 }, { id: 103 }],
      });

      const morningHour = randInt(7, 9);
      const afternoonHour = randInt(12, 14);
      const eveningHour = randInt(16, 22);

      await LocalNotifications.schedule({
        notifications: [
          {
            id: 101,
            title: '⚡ Daily Streak Ready!',
            body: 'Claim your daily Coins & Gems in Arrow Puzzle before your streak resets.',
            isExactNotification: false,
            schedule: { on: { hour: morningHour, minute: randInt(0, 59) }, repeats: true, allowWhileIdle: false },
          },
          {
            id: 102,
            title: '🧩 Quick Brain Break',
            body: 'A new shaped arrow maze is waiting. Can you clear it without losing a heart?',
            isExactNotification: false,
            schedule: { on: { hour: afternoonHour, minute: randInt(0, 59) }, repeats: true, allowWhileIdle: false },
          },
          {
            id: 103,
            title: '🔥 Hearts Full — Play Now!',
            body: 'Your 5 lives are recharged. Push for the next Circuit Vault milestone!',
            isExactNotification: false,
            schedule: { on: { hour: eveningHour, minute: randInt(0, 59) }, repeats: true, allowWhileIdle: false },
          },
        ],
      });
    } catch {
      // Ignore on web browsers or if exact alarm permission is restricted
    }
  }
}

export const notifications = new NotificationService();
