import {
  AdMob,
  BannerAdOptions,
  BannerAdPosition,
  BannerAdSize,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';
import { Capacitor } from '@capacitor/core';

const IS_TESTING = import.meta.env.VITE_ADMOB_TESTING === 'true';

const AD_IDS = IS_TESTING
  ? {
      banner: 'ca-app-pub-3940256099942544/6300978111',
      interstitial: 'ca-app-pub-3940256099942544/1033173712',
      rewarded: 'ca-app-pub-3940256099942544/5224354917',
    }
  : {
      banner: 'ca-app-pub-8386051374466236/1552334247',
      interstitial: 'ca-app-pub-8386051374466236/8705220904',
      rewarded: 'ca-app-pub-8386051374466236/4267282449',
    };

class AdService {
  private initialized = false;
  private adsDisabled = false;

  public async init(removeAds: boolean): Promise<void> {
    this.adsDisabled = removeAds;
    if (!Capacitor.isNativePlatform()) return;
    try {
      await AdMob.initialize({
        initializeForTesting: IS_TESTING,
      });
      this.initialized = true;
      if (!this.adsDisabled) {
        await this.showBanner();
      }
    } catch {
      // ignore on unsupported environments
    }
  }

  public async setRemoveAds(removeAds: boolean): Promise<void> {
    this.adsDisabled = removeAds;
    if (removeAds) {
      await this.hideBanner();
    }
  }

  public async showBanner(): Promise<void> {
    if (!this.initialized || this.adsDisabled || !Capacitor.isNativePlatform()) return;
    try {
      const options: BannerAdOptions = {
        adId: AD_IDS.banner,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin: 0,
        isTesting: IS_TESTING,
      };
      await AdMob.showBanner(options);
    } catch {
      // ignore
    }
  }

  public async hideBanner(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await AdMob.hideBanner();
    } catch {
      // ignore
    }
  }

  public async showInterstitial(): Promise<void> {
    if (!this.initialized || this.adsDisabled || !Capacitor.isNativePlatform()) return;
    try {
      await AdMob.prepareInterstitial({
        adId: AD_IDS.interstitial,
        isTesting: IS_TESTING,
      });
      await AdMob.showInterstitial();
    } catch {
      // ignore
    }
  }

  public async showRewarded(onReward: () => void): Promise<void> {
    if (!this.initialized || !Capacitor.isNativePlatform()) {
      onReward();
      return;
    }

    let rewarded = false;
    try {
      const listener = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
        rewarded = true;
      });
      await AdMob.prepareRewardVideoAd({
        adId: AD_IDS.rewarded,
        isTesting: IS_TESTING,
      });
      await AdMob.showRewardVideoAd();
      await listener.remove();
      if (rewarded) {
        onReward();
      }
    } catch {
      // Fallback if ad failed to load so user isn't stuck
      onReward();
    }
  }
}

export const ads = new AdService();
