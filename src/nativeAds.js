import { Capacitor } from "@capacitor/core";
import { AdMob, AdmobConsentStatus } from "@capacitor-community/admob";

const INTERSTITIAL_IDS = {
  "no-teen": "ca-app-pub-3658746791302771/6278739243",
  "little-chess": "ca-app-pub-3658746791302771/6802976715"
};
const COMPLETIONS_PER_AD = 2;
let initialized = false;
let initializationPromise = null;
let interstitialPreparedFor = null;
let adInProgress = false;
let inMemoryCompletionCounts = { "no-teen": 0, "little-chess": 0 };

async function prepareNextInterstitial(game) {
  if (!initialized || interstitialPreparedFor || adInProgress) return;
  const adId = INTERSTITIAL_IDS[game];
  if (!adId) return;
  try {
    // Test mode stays enabled while validating the registered app and ad-unit configuration.
    await AdMob.prepareInterstitial({ adId, isTesting: true });
    interstitialPreparedFor = game;
  } catch (error) {
    console.warn("AdMob interstitial could not be loaded:", error);
  }
}

export async function initializeNativeAds() {
  if (!Capacitor.isNativePlatform()) return false;
  if (initialized) return true;
  if (initializationPromise) return initializationPromise;
  initializationPromise = (async () => {
    try {
      let consent = await AdMob.requestConsentInfo();
      if (consent.isConsentFormAvailable && consent.status === AdmobConsentStatus.REQUIRED) {
        consent = await AdMob.showConsentForm();
      }
      if (!consent.canRequestAds) return false;
      await AdMob.initialize();
      initialized = true;
      return true;
    } catch (error) {
      console.warn("AdMob initialization skipped:", error);
      return false;
    } finally {
      initializationPromise = null;
    }
  })();
  return initializationPromise;
}

export async function showGameEndAd(game = "little-chess") {
  if (!Capacitor.isNativePlatform() || adInProgress || !INTERSTITIAL_IDS[game]) return;
  let completedGames = 0;
  const storageKey = `no-teen-ad-game-completions-${game}`;
  try {
    completedGames = Number(localStorage.getItem(storageKey) || 0);
    if (!Number.isFinite(completedGames) || completedGames < 0) completedGames = 0;
    completedGames += 1;
    inMemoryCompletionCounts[game] = completedGames;
    localStorage.setItem(storageKey, String(completedGames));
  } catch {
    completedGames = ++inMemoryCompletionCounts[game];
  }
  if (completedGames % COMPLETIONS_PER_AD !== 0) return;
  if (!initialized && !(await initializeNativeAds())) return;
  if (interstitialPreparedFor !== game) {
    interstitialPreparedFor = null;
    await prepareNextInterstitial(game);
  }
  if (interstitialPreparedFor !== game) return;
  adInProgress = true;
  interstitialPreparedFor = null;
  try {
    await AdMob.showInterstitial({ adId: INTERSTITIAL_IDS[game] });
  } catch (error) {
    console.warn("AdMob interstitial was not shown:", error);
  } finally {
    adInProgress = false;
    void prepareNextInterstitial(game);
  }
}
