import { Capacitor } from "@capacitor/core";
import { AdMob, AdmobConsentStatus } from "@capacitor-community/admob";

const TEST_INTERSTITIAL_ID = "ca-app-pub-3940256099942544/1033173712";
const COMPLETIONS_PER_AD = 2;
let initialized = false;
let initializationPromise = null;
let interstitialPrepared = false;
let adInProgress = false;
let inMemoryCompletionCount = 0;

async function prepareNextInterstitial() {
  if (!initialized || interstitialPrepared || adInProgress) return;
  try {
    await AdMob.prepareInterstitial({ adId: TEST_INTERSTITIAL_ID, isTesting: true });
    interstitialPrepared = true;
  } catch (error) {
    console.warn("NO TEEN test interstitial could not be loaded:", error);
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
      await prepareNextInterstitial();
      return true;
    } catch (error) {
      console.warn("NO TEEN AdMob initialization skipped:", error);
      return false;
    } finally {
      initializationPromise = null;
    }
  })();

  return initializationPromise;
}

export async function showGameEndAd() {
  if (!Capacitor.isNativePlatform() || adInProgress) return;

  let completedGames = 0;
  try {
    completedGames = Number(localStorage.getItem("no-teen-ad-game-completions") || 0);
    if (!Number.isFinite(completedGames) || completedGames < 0) completedGames = 0;
    completedGames += 1;
    inMemoryCompletionCount = completedGames;
    localStorage.setItem("no-teen-ad-game-completions", String(completedGames));
  } catch {
    completedGames = ++inMemoryCompletionCount;
  }

  // Keep the experience light: show a full-screen ad after every second completed match.
  if (completedGames % COMPLETIONS_PER_AD !== 0) return;

  if (!initialized) {
    const ready = await initializeNativeAds();
    if (!ready) return;
  }
  if (!interstitialPrepared) await prepareNextInterstitial();
  if (!interstitialPrepared) return;

  adInProgress = true;
  interstitialPrepared = false;
  try {
    await AdMob.showInterstitial({ adId: TEST_INTERSTITIAL_ID });
  } catch (error) {
    console.warn("NO TEEN test interstitial was not shown:", error);
  } finally {
    adInProgress = false;
    void prepareNextInterstitial();
  }
}
