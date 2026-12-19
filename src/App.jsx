import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import PremiumBoardPanel from "./little-chess/PremiumBoardPanel.jsx";
import PremiumMatchTools from "./little-chess/PremiumMatchTools.jsx";
import GamingClubActivities from "./GamingClubActivities.jsx";
import {
  COLS,
  ROWS,
  createInitialState,
  getLayoutIdForDifficulty,
  getLayoutIdForSeed,
  getCompleteTurnOptions,
  applyCompleteTurn,
  getWinner,
  chooseAiMove,
  getCapturesForPiece,
  applyKingKillPower
} from "./little-chess/littleChess.js";

function playReactionTone() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const now = context.currentTime;
    // Two resonant bell strikes: a bright "ding" followed by a lower "dong".
    [[880, 0, 0.42], [659.25, 0.29, 0.58]].forEach(([fundamental, delay, decay]) => {
      [[1, 0.72], [2.01, 0.22], [2.76, 0.10]].forEach(([partial, level]) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(fundamental * partial, now + delay);
        gain.gain.setValueAtTime(0.0001, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.105 * level, now + delay + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + decay);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(now + delay);
        oscillator.stop(now + delay + decay + 0.02);
      });
    });
    window.setTimeout(() => context.close().catch(() => {}), 1050);
  } catch {}
}
const icons = {
  back: "←",
  rules: "?",
  sound: "♪",
  mute: "×",
  undo: "↶",
  restart: "↻"
};

function isCaptureMove(move) {
  return Boolean(move && ((Array.isArray(move.captures) && move.captures.length > 0) || move.captured != null || (move.piecesCaptured || 0) > 0));
}

const APPLAUSE_AUDIO_URL = "https://commons.wikimedia.org/wiki/Special:Redirect/file/Sound_Effects_-_Applause_after_a_concert.ogg";


function appSound(enabled, type) {
  if (!enabled) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    const notes = type === "move" ? [[523.25, 0, 0.12], [659.25, 0.045, 0.19]] : [[type === "capture" ? 180 : 520, 0, 0.16]];
    notes.forEach(([frequency, delay, duration]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const overtone = ctx.createOscillator();
      const overtoneGain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency, now + delay);
      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(frequency * 2.01, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(type === "move" ? 0.055 : 0.08, now + delay + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      overtoneGain.gain.setValueAtTime(0.0001, now + delay);
      overtoneGain.gain.exponentialRampToValueAtTime(type === "move" ? 0.012 : 0.018, now + delay + 0.008);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration * 0.72);
      osc.connect(gain); gain.connect(ctx.destination);
      overtone.connect(overtoneGain); overtoneGain.connect(ctx.destination);
      osc.start(now + delay); osc.stop(now + delay + duration + 0.02);
      overtone.start(now + delay); overtone.stop(now + delay + duration + 0.02);
    });
    window.setTimeout(() => { if (ctx.state !== "closed") ctx.close().catch(() => {}); }, 450);
  } catch {}
}

function App() {
  const initialParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const pendingGameReturn = (() => {
    try {
      return window.sessionStorage.getItem("no-teen-game-auth-return");
    } catch {
      return null;
    }
  })();
  const pendingNoTeenSignupReturn = (() => {
    try { return window.sessionStorage.getItem("no-teen-signup-return"); }
    catch { return null; }
  })();
  const requestedGame = initialParams.get("game");
  const requestedMode = initialParams.get("mode");
  const pushInviteId = initialParams.get("pushInvite");
  const pushInviteAction = initialParams.get("pushAction");
  const pushInviteGame = initialParams.get("game");
  const shareInviteCode = (initialParams.get("invite") || "").trim().toUpperCase();
  const referralCodeFromUrl = (initialParams.get("ref") || "").trim().toUpperCase();
  const shareInviteHost = (initialParams.get("host") || "Your friend").trim();
  const shareInviteVariant = (initialParams.get("variant") || initialParams.get("difficulty") || "standard").trim();
  const shareInviteGame = pushInviteGame === "no-teen" ? "no-teen" : "little-chess";
  const isLittleChessMode = requestedGame === "little-chess" && ["local", "ai", "online"].includes(requestedMode);
  const isNoTeenMode = requestedGame === "no-teen" && ["local", "cpu", "online"].includes(requestedMode);
  const updateReturn = (() => { try { const value = JSON.parse(window.sessionStorage.getItem("no-teen-update-return") || "null"); return value && typeof value === "object" ? value : null; } catch { return null; } })();
  const onlineReturn = initialParams.get("online") === "1" || (requestedGame === "little-chess" && requestedMode === "online") || pendingGameReturn === "little-chess-online";
  const noTeenOnlineReturn = (requestedGame === "no-teen" && requestedMode === "online") || pendingGameReturn === "no-teen-online";
  const validScreens = ["welcome", "auth", "games", "modes", "no-teen-modes", "game", "no-teen-game", "rules"];
  const isStandaloneApp = (() => { try { return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true; } catch { return false; } })();
  const normalInitialScreen = validScreens.includes(updateReturn?.screen) ? updateReturn.screen : noTeenOnlineReturn ? "no-teen-game"
    : onlineReturn ? "game"
    : pendingNoTeenSignupReturn === "1" ? "games"
    : shareInviteCode && shareInviteGame === "no-teen" ? "no-teen-game"
    : shareInviteCode ? "game"
    : isNoTeenMode ? "no-teen-game"
    : isLittleChessMode ? "game"
    : requestedGame === "no-teen" ? "no-teen-modes"
    : requestedGame === "little-chess" ? "modes" : "welcome";
  // Browser visitors see the install landing first; the installed PWA opens the normal app.
  const initialScreen = shareInviteCode ? "install" : isStandaloneApp ? normalInitialScreen : "install";
  const [screen, setScreen] = useState(initialScreen);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");

  const [mode, setMode] = useState(["local", "ai", "online"].includes(updateReturn?.mode) ? updateReturn.mode : onlineReturn ? "online" : isLittleChessMode ? requestedMode : "local");
  const [gameVariant, setGameVariant] = useState(updateReturn?.gameVariant === "fun" ? "fun" : "hard");
  const [googleUser, setGoogleUser] = useState(null);
  const [guestMode, setGuestMode] = useState(() => { try { return window.sessionStorage.getItem("no-teen-guest-mode") === "1"; } catch { return false; } });
  const [onlineListOpen, setOnlineListOpen] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [noTeenMode, setNoTeenMode] = useState(["cpu", "local", "online"].includes(updateReturn?.noTeenMode) ? updateReturn.noTeenMode : noTeenOnlineReturn ? "online" : isNoTeenMode ? requestedMode : "cpu");
  const [noTeenTournamentMatchId, setNoTeenTournamentMatchId] = useState("");
  const savedAudioSettings = (() => { try { return JSON.parse(localStorage.getItem("game-audio-settings") || "null"); } catch { return null; } })();
  const [sharedAuthReady, setSharedAuthReady] = useState(false);
  const [pushNotificationStatus, setPushNotificationStatus] = useState("Daily reward reminders and game invitations are not enabled on this device.");
  const [pushNotificationsEnabled, setPushNotificationsEnabled] = useState(false);
  const [showNotificationPrompt, setShowNotificationPrompt] = useState(() => {
    try { return isStandaloneApp && !localStorage.getItem("no-teen-notification-prompt-choice") && (!("Notification" in window) || Notification.permission === "default"); }
    catch { return false; }
  });
  const [appUpdating, setAppUpdating] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(isStandaloneApp);
  const installApp = async () => {
    if (isInstalled) return;
    if (!deferredInstallPrompt) {
      window.alert("To install NO TEEN, open the browser menu (⋮) and choose Install app or Add to Home screen. Then open the NO TEEN icon. One app includes both NO TEEN and Little Chess.");
      return;
    }
    try {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
    } catch {}
    setDeferredInstallPrompt(null);
  };
  // A fresh iframe URL on every app load prevents legacy game HTML from staying cached.
  const [iframeBuildId] = useState(() => Date.now().toString(36));
  const handleAppUpdate = async () => {
    if (appUpdating) return;
    setAppUpdating(true);
    try {
      try { window.sessionStorage.setItem("no-teen-update-return", JSON.stringify({ screen, mode, noTeenMode, gameVariant })); } catch {}
      const checkUrl = new URL(window.location.href);
      checkUrl.searchParams.set("__update_check", String(Date.now()));
      const response = await fetch(checkUrl.pathname + checkUrl.search, { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
      if (!response.ok) throw new Error("Update check failed");
      const latestUrl = new URL(window.location.href);
      latestUrl.searchParams.set("__app_update", String(Date.now()));
      window.location.replace(latestUrl.toString());
    } catch {
      setAppUpdating(false);
      window.alert("Update check failed. Please check your internet connection and try again.");
    }
  };
  useEffect(() => {
    if (referralCodeFromUrl) {
      try { window.localStorage.setItem("no-teen-pending-referral-code", referralCodeFromUrl); } catch {}
    }
  }, [referralCodeFromUrl]);

  useEffect(() => {
    if (!updateReturn) return;
    try { window.sessionStorage.removeItem("no-teen-update-return"); } catch {}
  }, []);

  useEffect(() => {
    if (!pendingGameReturn) return;
    try { window.sessionStorage.removeItem("no-teen-game-auth-return"); } catch {}
  }, [pendingGameReturn]);

  useEffect(() => {
    if (pendingNoTeenSignupReturn !== "1") return;
    try { window.sessionStorage.removeItem("no-teen-signup-return"); } catch {}
  }, [pendingNoTeenSignupReturn]);

  const [difficulty, setDifficulty] = useState("medium");
  const [state, setState] = useState(() => createInitialState(gameVariant));
  const [powerMoves, setPowerMoves] = useState({ 1: true, 2: true });
  const [powerMoveArmed, setPowerMoveArmed] = useState(false);
  const [kingKillArmed, setKingKillArmed] = useState(false);
  const [funChallenge, setFunChallenge] = useState(gameVariant === "fun" ? { player: 1, remaining: 3, text: "Surprise: capture one piece in your next 3 turns!" } : null);
  const [funBonuses, setFunBonuses] = useState({ 1: 0, 2: 0 });
  const [funCombos, setFunCombos] = useState({ 1: 0, 2: 0 });
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(null);
  const [pendingCapture, setPendingCapture] = useState(null);
  const [destinations, setDestinations] = useState([]);
  const [sound, setSound] = useState(savedAudioSettings?.effectsOn ?? true);
  const [musicOn, setMusicOn] = useState(savedAudioSettings?.musicOn ?? true);
  const [touchOn, setTouchOn] = useState(savedAudioSettings?.touchOn ?? true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [difficultyPickerOpen, setDifficultyPickerOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [coinWalletOpen, setCoinWalletOpen] = useState(false);
  const [gamingClubOpen, setGamingClubOpen] = useState(false);
  const [clubLeaderboard, setClubLeaderboard] = useState([]);
  const [clubLeaderboardLoading, setClubLeaderboardLoading] = useState(false);
  const [clubLeaderboardMessage, setClubLeaderboardMessage] = useState("");
  const [practiceAchievementsOpen, setPracticeAchievementsOpen] = useState(false);
  const [coinWallet, setCoinWallet] = useState(null);
  const [coinTransactions, setCoinTransactions] = useState([]);
  const [coinShopItems, setCoinShopItems] = useState([]);
  const [coinInventory, setCoinInventory] = useState([]);
  const [coinEquippedItems, setCoinEquippedItems] = useState([]);
  const [coinAchievements, setCoinAchievements] = useState(null);
  const [practiceAchievements, setPracticeAchievements] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("no-teen-practice-achievements") || "{}");
      return {
        littleChessComputer: Number(saved.littleChessComputer) || 0,
        littleChessPlayer1: Number(saved.littleChessPlayer1) || 0,
        littleChessPlayer2: Number(saved.littleChessPlayer2) || 0,
        noTeenComputer: Number(saved.noTeenComputer) || 0,
        noTeenPlayer1: Number(saved.noTeenPlayer1) || 0,
        noTeenPlayer2: Number(saved.noTeenPlayer2) || 0
      };
    } catch {
      return { littleChessComputer: 0, littleChessPlayer1: 0, littleChessPlayer2: 0, noTeenComputer: 0, noTeenPlayer1: 0, noTeenPlayer2: 0 };
    }
  });
  const practiceRecordedRef = useRef(false);
  const practiceEventIdsRef = useRef(new Set());
  const [matchEquippedItems, setMatchEquippedItems] = useState([]);
  const [coinWalletLoading, setCoinWalletLoading] = useState(false);
  const [coinWalletBusy, setCoinWalletBusy] = useState(false);
  const [coinWalletMessage, setCoinWalletMessage] = useState("");
  const [dailyRewardClaimed, setDailyRewardClaimed] = useState(false);
  const [referralInfo, setReferralInfo] = useState(null);
  const referralAttemptedRef = useRef(false);
  const dailyRewardAttemptedRef = useRef(new Set());
  const [legalPage, setLegalPage] = useState(null);
  const [musicStyle, setMusicStyle] = useState(savedAudioSettings?.musicStyle === "custom" ? "custom" : "piano");
  const [musicVolume, setMusicVolume] = useState(Number.isFinite(savedAudioSettings?.musicVolume) ? Math.min(1, Math.max(0, savedAudioSettings.musicVolume)) : 0.8);
  const audioContextRef = useRef(null);
  const [language, setLanguage] = useState("en");
  const [capturingPiece, setCapturingPiece] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [captureFlash, setCaptureFlash] = useState([]);
  const [captureNotice, setCaptureNotice] = useState("");
  const [kingKillAnnouncement, setKingKillAnnouncement] = useState("");
  const [kingDeathEffect, setKingDeathEffect] = useState(null);
  const [captureCelebration, setCaptureCelebration] = useState(null);
  const [captureLock, setCaptureLock] = useState(false);
  const captureCelebrationTimer = useRef(null);
  const captureTextTimerRef = useRef(null);
  const captureAudioStopTimer = useRef(null);
  const captureAudioRef = useRef(null);
  const kingDeathTimer = useRef(null);
  const previousKingPointsRef = useRef(state.kingPoints);
  const kingKillAnnouncementTimer = useRef(null);
  const captureNoticeTimer = useRef(null);
  const [lastMove, setLastMove] = useState(null);
  const captureTimer = useRef(null);
  const aiTimer = useRef(null);
  const [premiumPanelOpen, setPremiumPanelOpen] = useState(false);
  const [noTeenPremiumRoom, setNoTeenPremiumRoom] = useState(null);
  const [onlineRoom, setOnlineRoom] = useState(null);
  const [onlineCoinBalances, setOnlineCoinBalances] = useState(null);
  const [coinStakeAmount, setCoinStakeAmount] = useState(0);
  const [onlineReaction, setOnlineReaction] = useState(null);
  const [turnElapsed, setTurnElapsed] = useState(0);
  const [reactionReady, setReactionReady] = useState(true);
  const reactionCooldownRef = useRef(0);
  const turnStartedAtRef = useRef(Date.now());
  const onlineRoomIdRef = useRef(null);
  const onlineRoomSnapshotRef = useRef("");
  const onlineGameStateRef = useRef(null);
  const [onlineStatus, setOnlineStatus] = useState("");
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [onlineInvites, setOnlineInvites] = useState([]);
  const [unreadInviteCount, setUnreadInviteCount] = useState(0);
  const [invitationBellOpen, setInvitationBellOpen] = useState(false);
  const [seeOnlineOpen, setSeeOnlineOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [exitConfirmBusy, setExitConfirmBusy] = useState(false);
  const [exitConfirmError, setExitConfirmError] = useState("");
  const supabaseRef = useRef(null);
  const onlineUserRef = useRef(null);
  const roomChannelRef = useRef(null);
  const roomPollRef = useRef(null);
  const presenceChannelRef = useRef(null);
  const inviteChannelRef = useRef(null);
  const autoRoomAttemptRef = useRef("");

  useEffect(() => {
    const onNoTeenPremiumRoom = (event) => {
      if (event.origin !== window.location.origin) return;
      const frame = document.querySelector('iframe[title="NO TEEN classic game"]');
      if (!frame || event.source !== frame.contentWindow) return;
      if (event.data?.type === "NO_TEEN_PREMIUM_ROOM") {
        const room = event.data.room;
        if (room?.premium_board_id && room?.host_id && room?.guest_id) setNoTeenPremiumRoom(room);
        else if (room?.premium_board_id) setNoTeenPremiumRoom(room);
      } else if (event.data?.type === "NO_TEEN_PREMIUM_ROOM_CLOSED") {
        setNoTeenPremiumRoom(null);
      }
    };
    window.addEventListener("message", onNoTeenPremiumRoom);
    return () => window.removeEventListener("message", onNoTeenPremiumRoom);
  }, []);

  // Keep Android/browser Back inside an active NO TEEN game until the player confirms.
  useEffect(() => {
    if (screen !== "no-teen-game" && screen !== "game") return;
    const addGuard = () => window.history.pushState({ noTeenGameGuard: true }, "", window.location.href);
    addGuard();
    const onPopState = () => {
      addGuard();
      setExitConfirmError("");
      setExitConfirmOpen(true);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [screen]);

  const confirmLittleChessExit = async () => {
    if (exitConfirmBusy) return;
    setExitConfirmBusy(true);
    setExitConfirmError("");
    try {
      if (mode === "online" && onlineRoom && googleUser) {
        const client = await getOnlineClient();
        if (onlineRoom.status === "playing") {
          const opponentId = onlineRoom.host_id === onlineUserRef.current?.id ? onlineRoom.guest_id : onlineRoom.host_id;
          if (opponentId) {
            const { error } = await client.rpc("finish_game_room", { p_room_id: onlineRoom.id, p_winner_id: opponentId });
            if (error) throw error;
          }
        } else if (onlineRoom.status === "waiting" && onlineRoom.host_id === onlineUserRef.current?.id && !onlineRoom.guest_id) {
          const { error } = await client.rpc("cancel_waiting_little_chess_room", { p_room_id: onlineRoom.id });
          if (error) throw error;
        }
        if (roomPollRef.current) { window.clearInterval(roomPollRef.current); roomPollRef.current = null; }
        if (roomChannelRef.current) {
          await client.removeChannel(roomChannelRef.current);
          roomChannelRef.current = null;
        }
      }
      setOnlineRoom(null);
      onlineRoomSnapshotRef.current = "";
      onlineRoomIdRef.current = null;
      onlineGameStateRef.current = null;
      onlineGameStateRef.current = null;
      setExitConfirmOpen(false);
      setScreen("modes");
      setOnlineStatus("آپ آن لائن گیم سے باہر آ گئے ہیں۔");
    } catch (error) {
      setExitConfirmError(error.message || "Could not close the game. Please try again.");
    } finally { setExitConfirmBusy(false); }
  };

  const confirmNoTeenExit = async () => {
    if (exitConfirmBusy) return;
    setExitConfirmBusy(true);
    setExitConfirmError("");
    try {
      const frame = document.querySelector('iframe[title="NO TEEN classic game"]');
      if (frame?.contentWindow) {
        await new Promise((resolve, reject) => {
          const timeout = window.setTimeout(() => { window.removeEventListener("message", onMessage); reject(new Error("Could not close the online game. Please try again.")); }, 7000);
          const onMessage = (event) => {
            if (event.origin !== window.location.origin || event.source !== frame.contentWindow || event.data?.type !== "NO_TEEN_EXIT_COMPLETE") return;
            window.clearTimeout(timeout);
            window.removeEventListener("message", onMessage);
            if (event.data.ok) resolve(); else reject(new Error(event.data.error || "Could not close the online game."));
          };
          window.addEventListener("message", onMessage);
          frame.contentWindow.postMessage({ type: "NO_TEEN_EXIT_REQUEST" }, window.location.origin);
        });
      }
      setExitConfirmOpen(false);
      setScreen("no-teen-modes");
    } catch (error) {
      setExitConfirmError(error.message || "Could not close the game. Please try again.");
    } finally { setExitConfirmBusy(false); }
  };


  const announceKingKill = (message) => {
    setKingKillAnnouncement(message);
    clearTimeout(kingKillAnnouncementTimer.current);
    kingKillAnnouncementTimer.current = setTimeout(() => setKingKillAnnouncement(""), 7000);
  };
  const startKingDeathEffect = ({ target, victim, attackerFrom = null, attackerTo = null, kind = "strike" }) => {
    clearTimeout(kingDeathTimer.current);
    setKingDeathEffect({ target, victim, attackerFrom, attackerTo, kind, id: Date.now() });
    if (sound) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), now = ctx.currentTime;
        const boom = ctx.createOscillator(), gain = ctx.createGain();
        boom.type = "sawtooth"; boom.frequency.setValueAtTime(140, now); boom.frequency.exponentialRampToValueAtTime(32, now + 1.05);
        gain.gain.setValueAtTime(.23, now); gain.gain.exponentialRampToValueAtTime(.001, now + 1.15);
        boom.connect(gain); gain.connect(ctx.destination); boom.start(); boom.stop(now + 1.2);
        const ring = ctx.createOscillator(), ringGain = ctx.createGain();
        ring.type = "triangle"; ring.frequency.setValueAtTime(720, now); ring.frequency.exponentialRampToValueAtTime(85, now + .9);
        ringGain.gain.setValueAtTime(.12, now); ringGain.gain.exponentialRampToValueAtTime(.001, now + .95);
        ring.connect(ringGain); ringGain.connect(ctx.destination); ring.start(); ring.stop(now + 1);
        setTimeout(() => { if (ctx.state !== "closed") ctx.close().catch(() => {}); }, 1300);
      } catch {}
    }
    kingDeathTimer.current = setTimeout(() => setKingDeathEffect(null), 3900);
  };
  useEffect(() => {
    const previous = previousKingPointsRef.current;
    const current = state.kingPoints;
    if (previous && current) {
      for (const victim of [1, 2]) {
        if (previous[victim] != null && current[victim] == null) {
          const target = previous[victim], captures = lastMove?.captures || [];
          const index = captures.indexOf(target);
          const route = lastMove ? [lastMove.from, ...(lastMove.path || [lastMove.to])] : [];
          const physicalStrike = index >= 0 && route.length > 1;
          startKingDeathEffect({
            target, victim,
            attackerFrom: physicalStrike ? route[index] ?? lastMove.from : null,
            attackerTo: physicalStrike ? route[index + 1] ?? lastMove.to : null,
            kind: physicalStrike ? "strike" : "power"
          });
        }
      }
    }
    previousKingPointsRef.current = current;
  }, [state.kingPoints, lastMove?.animationId]);

  const playCaptureCelebration = (count, isKing = false) => {
    clearTimeout(captureCelebrationTimer.current);
    clearTimeout(captureTextTimerRef.current);
    clearTimeout(captureAudioStopTimer.current);
    if (captureAudioRef.current) {
      captureAudioRef.current.pause();
      captureAudioRef.current = null;
    }
    const label = isKing ? "KING KILL!" : count >= 3 ? "TRIPLE KILL!" : count === 2 ? "DOUBLE KILL!" : "KILL!";
    setCaptureCelebration({ label, id: Date.now() });
    setCaptureLock(true);

    let audioDone = !sound;
    let voiceDone = !sound || typeof window === "undefined" || !("speechSynthesis" in window);
    let textDone = false;
    let released = false;
    const releaseIfReady = () => {
      if (released || !audioDone || !voiceDone || !textDone) return;
      released = true;
      clearTimeout(captureCelebrationTimer.current);
      clearTimeout(captureTextTimerRef.current);
      clearTimeout(captureAudioStopTimer.current);
      setCaptureCelebration(null);
      setCaptureLock(false);
      if (captureAudioRef.current) captureAudioRef.current = null;
    };

    // The text remains visible while the real applause recording plays.
    captureTextTimerRef.current = setTimeout(() => {
      textDone = true;
      setCaptureCelebration(null);
      releaseIfReady();
    }, sound ? 3800 : 2600);

    // Failsafe prevents a blocked mobile audio/voice event from freezing the turn.
    captureCelebrationTimer.current = setTimeout(() => {
      audioDone = true;
      voiceDone = true;
      textDone = true;
      if (captureAudioRef.current) {
        captureAudioRef.current.pause();
        captureAudioRef.current = null;
      }
      setCaptureCelebration(null);
      releaseIfReady();
    }, sound ? 5200 : 3000);

    if (sound) {
      try {
        const audio = new Audio(APPLAUSE_AUDIO_URL);
        captureAudioRef.current = audio;
        audio.preload = "auto";
        audio.volume = 0.78;
        audio.onended = () => { audioDone = true; releaseIfReady(); };
        audio.onerror = () => { audioDone = true; releaseIfReady(); };
        captureAudioStopTimer.current = setTimeout(() => {
          audio.pause();
          try { audio.currentTime = 0; } catch {}
          audioDone = true;
          releaseIfReady();
        }, 3800);
        const playback = audio.play();
        if (playback?.catch) playback.catch(() => {
          clearTimeout(captureAudioStopTimer.current);
          audioDone = true;
          releaseIfReady();
        });
      } catch {
        audioDone = true;
      }

      try {
        window.speechSynthesis.cancel();
        const voice = new SpeechSynthesisUtterance(label);
        voice.lang = "en-US";
        voice.rate = 0.88;
        voice.pitch = 0.78;
        voice.volume = 1;
        voice.onend = () => { voiceDone = true; releaseIfReady(); };
        voice.onerror = () => { voiceDone = true; releaseIfReady(); };
        window.speechSynthesis.speak(voice);
      } catch {
        voiceDone = true;
      }
    }
    releaseIfReady();
  };

  const showCapturedPieces = (move, currentState) => {
    const points = move.captures || (move.captured != null ? [move.captured] : []);
    if (!points.length) return;
    const opponent = currentState.turn === 1 ? 2 : 1;
    const kingPoint = currentState.kingPoints?.[opponent];
    const kingCaptured = points.includes(kingPoint);
    playCaptureCelebration(points.length, kingCaptured);
    setCaptureFlash(points.map((point) => ({ point, player: opponent, isKing: point === kingPoint })));
    const route = [move.from, ...(move.path || [move.to])];
    const details = points.map((point, index) => {
      const from = route[index] ?? move.from;
      const to = route[index + 1] ?? move.to;
      return `point ${point + 1} (jump ${from + 1} → ${to + 1})`;
    });
    const mover = currentState.turn === 1 ? "Gold" : "Navy";
    const victim = opponent === 1 ? "Gold" : "Navy";
    setCaptureNotice(kingCaptured
      ? `👑 KING CAPTURED! ${mover} took the ${victim} King by ${details.join(", ")}.`
      : `${mover} captured ${victim} piece at ${details.join("; ")}.`);
    if (kingCaptured) {
      const kingIndex = points.indexOf(kingPoint);
      const attackerFrom = route[kingIndex] ?? move.from;
      const attackerTo = route[kingIndex + 1] ?? move.to;
      announceKingKill(`👑 KING KILLED! ${mover} killed the ${victim} King with the piece from point ${attackerFrom + 1} to point ${attackerTo + 1}.`);
    }
    clearTimeout(captureNoticeTimer.current);
    captureNoticeTimer.current = setTimeout(() => setCaptureNotice(""), 5200);
    clearTimeout(captureTimer.current);
    captureTimer.current = setTimeout(() => setCaptureFlash([]), Math.max(2200, (move.path?.length || 1) * 850 + 650));
  };

  useEffect(() => {
    if (!sharedAuthReady || !googleUser?.id || guestMode || referralAttemptedRef.current) return;
    let pendingCode = "";
    try { pendingCode = window.localStorage.getItem("no-teen-pending-referral-code") || ""; } catch {}
    if (!pendingCode) return;
    referralAttemptedRef.current = true;
    let active = true;
    (async () => {
      try {
        const client = await getOnlineClient();
        const { data, error } = await client.rpc("apply_referral_code", { p_code: pendingCode });
        if (error) throw error;
        try { window.localStorage.removeItem("no-teen-pending-referral-code"); } catch {}
        if (active && data?.applied) {
          setCoinWalletMessage("Referral accepted. Your friend must complete one online match before your Rs.100 reward is credited.");
          if (coinWalletOpen) await loadCoinWallet();
        }
      } catch (error) {
        referralAttemptedRef.current = false;
        if (active) setCoinWalletMessage(error.message || "Referral link could not be processed. Please try again.");
      }
    })();
    return () => { active = false; };
  }, [sharedAuthReady, googleUser?.id, guestMode]);

  useEffect(() => {
    if (!sharedAuthReady || !googleUser?.id || guestMode || dailyRewardAttemptedRef.current.has(googleUser.id)) return;
    dailyRewardAttemptedRef.current.add(googleUser.id);
    let active = true;
    (async () => {
      try {
        const client = await getOnlineClient();
        const { data, error } = await client.rpc("claim_daily_coin_reward");
        if (error) throw error;
        if (active && data?.claimed) setCoinWalletMessage("Daily login bonus: 10 coins added to your shared wallet!");
        if (active && coinWalletOpen) await loadCoinWallet();
      } catch (error) {
        if (active) setCoinWalletMessage(error.message || "Daily login reward could not be processed.");
      }
    })();
    return () => { active = false; };
  }, [sharedAuthReady, googleUser?.id, guestMode, coinWalletOpen]);

  const winner = getWinner(state);
  const kingDeathPending = [1, 2].some((player) => previousKingPointsRef.current?.[player] != null && state.kingPoints?.[player] == null);
  const visibleWinner = winner && !kingDeathEffect && !kingDeathPending ? winner : null;

  const recordPracticeWin = (achievementKey) => {
    setPracticeAchievements((current) => {
      const next = { ...current, [achievementKey]: (Number(current[achievementKey]) || 0) + 1 };
      try { window.localStorage.setItem("no-teen-practice-achievements", JSON.stringify(next)); } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (!visibleWinner) {
      practiceRecordedRef.current = false;
      return;
    }
    if (screen !== "game" || mode === "online" || practiceRecordedRef.current) return;
    practiceRecordedRef.current = true;
    if (mode === "ai") {
      if (visibleWinner === 1) recordPracticeWin("littleChessComputer");
    } else if (mode === "local") {
      recordPracticeWin(visibleWinner === 1 ? "littleChessPlayer1" : "littleChessPlayer2");
    }
  }, [visibleWinner, mode, screen]);

  useEffect(() => {
    const onPracticeWin = (event) => {
      if (event.origin !== window.location.origin || event.data?.type !== "NO_TEEN_PRACTICE_WIN") return;
      const frame = document.querySelector('iframe[title="NO TEEN classic game"]');
      if (!frame || event.source !== frame.contentWindow) return;
      const { mode: gameMode, winner: gameWinner, matchId } = event.data;
      if (!matchId || !["cpu", "local"].includes(gameMode) || !["W", "B"].includes(gameWinner)) return;
      if (practiceEventIdsRef.current.has(matchId)) return;
      practiceEventIdsRef.current.add(matchId);
      if (gameMode === "cpu") {
        if (gameWinner === "W") recordPracticeWin("noTeenComputer");
      } else {
        recordPracticeWin(gameWinner === "W" ? "noTeenPlayer1" : "noTeenPlayer2");
      }
    };
    window.addEventListener("message", onPracticeWin);
    return () => window.removeEventListener("message", onPracticeWin);
  }, []);

  useEffect(() => {
    if (mode !== "online" || onlineRoom?.status !== "finished") return;
    // A player may leave before the board has a natural winner state. The room
    // status is authoritative: both devices must leave the old board regardless.
    const timer = window.setTimeout(async () => {
      try {
        if (roomPollRef.current) { window.clearInterval(roomPollRef.current); roomPollRef.current = null; }
        if (roomChannelRef.current && supabaseRef.current) { await supabaseRef.current.removeChannel(roomChannelRef.current); roomChannelRef.current = null; }
        setOnlineRoom(null);
        onlineRoomSnapshotRef.current = "";
        onlineRoomIdRef.current = null;
        onlineGameStateRef.current = null;
        setOnlineReaction(null);
        setOnlineStatus("Match finished. آپ دونوں آن لائن لابی میں واپس آ گئے ہیں۔ نیا روم بنائیں یا شامل ہوں۔");
      } catch (error) { setOnlineStatus(error.message || "Could not prepare the next room."); }
    }, visibleWinner ? 5000 : 1200);
    return () => window.clearTimeout(timer);
  }, [mode, onlineRoom?.id, onlineRoom?.status, visibleWinner]);
  const isAiTurn = mode === "ai" && state.turn === 2;
  const canPlayOnline = mode !== "online" || (onlineRoom?.status === "playing" && onlineRoom.current_turn === onlineUserRef.current?.id && !onlineBusy);

  const restart = (nextMode = mode, nextVariant = gameVariant, nextDifficulty = difficulty) => {
    practiceRecordedRef.current = false;
    clearTimeout(kingDeathTimer.current);
    setKingDeathEffect(null);
    const nextLayoutId = nextVariant === "hard" ? getLayoutIdForDifficulty(nextDifficulty, state.layoutId) : "classic";
    const nextInitialState = createInitialState(nextVariant, nextLayoutId);
    previousKingPointsRef.current = nextInitialState.kingPoints;
    setState(nextInitialState);
    setGameVariant(nextVariant);
    setDifficulty(nextDifficulty);
    setPowerMoves({ 1: true, 2: true });
    setPowerMoveArmed(false);
    setKingKillArmed(false);
    setFunChallenge(nextVariant === "fun" ? { player: 1, remaining: 3, text: "Surprise: capture one piece in your next 3 turns!" } : null);
    setFunBonuses({ 1: 0, 2: 0 });
    setFunCombos({ 1: 0, 2: 0 });
    setHistory([]);
    setSelected(null);
    setPendingCapture(null);
    setDestinations([]);
    setCapturingPiece(null);
    setCaptureFlash([]);
    setCaptureCelebration(null);
    setCaptureLock(false);
    if (captureAudioRef.current) { captureAudioRef.current.pause(); captureAudioRef.current = null; }
    clearTimeout(captureCelebrationTimer.current);
    clearTimeout(captureTextTimerRef.current);
    clearTimeout(captureAudioStopTimer.current);
    setLastMove(null);
    clearTimeout(captureTimer.current);
    setThinking(false);
    setMode(nextMode);
  };

  useEffect(() => {
    if (screen !== "no-teen-game" && noTeenTournamentMatchId) setNoTeenTournamentMatchId("");
  }, [screen, noTeenTournamentMatchId]);

  useEffect(() => {
    if (!sharedAuthReady || !googleUser) return;
    let pending = null;
    try { pending = window.sessionStorage.getItem("no-teen-pending-online"); } catch {}
    if (pending) {
      try { window.sessionStorage.removeItem("no-teen-pending-online"); window.sessionStorage.removeItem("no-teen-share-invite-accepted"); } catch {}
      if (pending === "little-chess") { restart("online"); setScreen("game"); setMode("online"); }
      if (pending === "no-teen") { setNoTeenMode("online"); setScreen("no-teen-game"); }
    } else {
      let acceptedShareInvite = false;
      try { acceptedShareInvite = !!shareInviteCode && window.sessionStorage.getItem("no-teen-share-invite-accepted") === shareInviteCode; } catch {}
      if (acceptedShareInvite) {
        try { window.sessionStorage.removeItem("no-teen-share-invite-accepted"); } catch {}
        if (shareInviteGame === "no-teen") { setNoTeenMode("online"); setScreen("no-teen-game"); }
        else { restart("online"); setMode("online"); setScreen("game"); }
      } else if (screen === "welcome" || screen === "auth") setScreen("games");
    }
  }, [sharedAuthReady, googleUser, shareInviteCode, shareInviteGame]);

  useEffect(() => {
    if (!sharedAuthReady || googleUser) return;
    if (screen === "game" && mode === "online") {
      try { window.sessionStorage.setItem("no-teen-pending-online", "little-chess"); } catch {}
      setScreen("auth");
    } else if (screen === "no-teen-game" && noTeenMode === "online") {
      try { window.sessionStorage.setItem("no-teen-pending-online", "no-teen"); } catch {}
      setScreen("auth");
    }
  }, [sharedAuthReady, googleUser, screen, mode, noTeenMode]);

  const startGame = (nextMode, nextDifficulty = difficulty) => {
    if (nextMode === "online" && typeof navigator !== "undefined" && !navigator.onLine) { window.alert("Play Online requires an internet connection. Computer and Two Players modes work offline."); return; }
    if (nextMode === "online" && guestMode) return;
    if (nextMode === "online" && !googleUser) {
      try { window.sessionStorage.setItem("no-teen-pending-online", "little-chess"); } catch {}
      setScreen("auth");
      return;
    }
    if (nextMode === "online") autoRoomAttemptRef.current = "";
    restart(nextMode, gameVariant, nextDifficulty);
    setOnlineRoom(null);
      onlineRoomSnapshotRef.current = "";
      onlineRoomIdRef.current = null;
    setOnlineStatus(nextMode === "online" ? "Create a room or join with a room code." : "");
    setRoomCodeInput("");
    setScreen("game");
  };

  const getOnlineClient = async () => {
    if (!supabaseRef.current) {
      const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.120.0");
      supabaseRef.current = createClient("https://wlcdrrclioudyhjxdvce.supabase.co", "sb_publishable_Gm-RsiruDqhY8ZjHF3BESg_V9QHiASf", { auth: { storage: window.localStorage, storageKey: "sb-wlcdrrclioudyhjxdvce-auth-token", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    }
    const client = supabaseRef.current;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (!data.session?.user || !["google", "facebook"].includes(data.session.user.app_metadata?.provider)) {
      throw new Error("Please sign in before playing online.");
    }
    onlineUserRef.current = data.session.user;
    return client;
  };

  const signInWithGoogle = async () => {
    setOnlineBusy(true);
    setOnlineStatus("");
    try {
      const client = await getOnlineClientWithoutAuth();
      window.sessionStorage.setItem("no-teen-game-auth-return", "little-chess-online");
      const redirectTo = `${window.location.origin}/?online=1`;
      const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
      if (error) {
        window.sessionStorage.removeItem("no-teen-game-auth-return");
        throw error;
      }
    } catch (error) {
      setOnlineStatus(error.message || "Google sign-in could not start. Please try again.");
      setOnlineBusy(false);
    }
  };


  const trackAnalyticsEvent = async (eventName, metadata = {}) => {
    try {
      const client = await getOnlineClientWithoutAuth();
      let sessionId = window.sessionStorage.getItem("nt-analytics-session");
      if (!sessionId) {
        sessionId = window.crypto?.randomUUID?.() || `nt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        window.sessionStorage.setItem("nt-analytics-session", sessionId);
      }
      await client.rpc("track_app_event", { p_event_name: eventName, p_session_id: sessionId, p_metadata: metadata });
    } catch (error) { console.warn("Analytics event could not be recorded", error); }
  };

  const refreshAdminAnalytics = async () => {
    if (analyticsLoading) return;
    setAnalyticsLoading(true);
    setAnalyticsError("");
    try {
      const client = await getOnlineClientWithoutAuth();
      const { data, error } = await client.rpc("get_admin_analytics", { p_days: 30 });
      if (error) throw error;
      setAnalyticsData(data);
    } catch (error) {
      setAnalyticsError(error?.message || "Analytics could not be loaded. Please try again.");
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const openAdminAnalytics = async () => {
    setAccountMenuOpen(false);
    setScreen("admin-analytics");
    await refreshAdminAnalytics();
  };

  useEffect(() => {
    if (!sharedAuthReady) return;
    trackAnalyticsEvent("app_open", { standalone: isStandaloneApp });
  }, [sharedAuthReady]);

  useEffect(() => {
    if (!sharedAuthReady) return;
    trackAnalyticsEvent("screen_view", { screen });
  }, [sharedAuthReady, screen]);

  useEffect(() => {
    const onInstalled = () => trackAnalyticsEvent("pwa_install", { source: "browser_install_prompt" });
    window.addEventListener("appinstalled", onInstalled);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  useEffect(() => {
    if (!onlineRoom?.id) return;
    if (onlineRoom.status === "playing") trackAnalyticsEvent("online_match_start", { game: screen === "no-teen-game" ? "no-teen" : "little-chess" });
    if (onlineRoom.status === "finished") trackAnalyticsEvent("online_match_finish", { game: screen === "no-teen-game" ? "no-teen" : "little-chess" });
  }, [onlineRoom?.id, onlineRoom?.status]);

  const getOnlineClientWithoutAuth = async () => {
    if (!supabaseRef.current) {
      const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.120.0");
      supabaseRef.current = createClient("https://wlcdrrclioudyhjxdvce.supabase.co", "sb_publishable_Gm-RsiruDqhY8ZjHF3BESg_V9QHiASf", { auth: { storage: window.localStorage, storageKey: "sb-wlcdrrclioudyhjxdvce-auth-token", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    }
    return supabaseRef.current;
  };

  const decodePushKey = (value) => {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = window.atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  };

  const persistPushSubscription = async (client, user, subscription) => {
    const keys = subscription.toJSON().keys || {};
    if (!keys.p256dh || !keys.auth) throw new Error("This device did not provide valid push notification keys.");
    const { error } = await client.from("game_push_subscriptions").upsert({
      user_id: user.id,
      endpoint: subscription.endpoint,
      p256dh: keys.p256dh,
      auth_secret: keys.auth,
      user_agent: navigator.userAgent
    }, { onConflict: "user_id,endpoint" });
    if (error) throw error;
  };

  const enableGameNotifications = async () => {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("Push notifications are not supported by this browser. Install the NO TEEN app in Chrome on Android.");
      }
      if (Notification.permission === "denied") {
        throw new Error("Notifications are blocked. Allow notifications for NO TEEN in your phone's app settings.");
      }
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Please allow notifications to receive daily reward reminders and game invitations.");
      const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const keyResponse = await fetch("/api/push/key", { cache: "no-store" });
      if (!keyResponse.ok) throw new Error("Push notifications are not configured yet. Please try again later.");
      const { publicKey } = await keyResponse.json();
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodePushKey(publicKey) });
      if (googleUser) {
        const client = await getOnlineClient();
        await persistPushSubscription(client, onlineUserRef.current || googleUser, subscription);
      }
      setPushNotificationsEnabled(true);
      setPushNotificationStatus(googleUser ? "Daily reward reminders and game invitations are enabled on this device." : "Allowed. Sign in to receive daily reward reminders and game invitations.");
      try { localStorage.setItem("no-teen-notification-prompt-choice", "allowed"); } catch {}
      setShowNotificationPrompt(false);
      return true;
    } catch (error) {
      setPushNotificationStatus(error.message || "Could not enable game notifications.");
      return false;
    }
  };

  const disableGameNotifications = async () => {
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration("/sw.js");
        const subscription = registration ? await registration.pushManager.getSubscription() : null;
        if (subscription) {
          if (googleUser) {
            const client = await getOnlineClient();
            await client.from("game_push_subscriptions").delete().eq("user_id", googleUser.id).eq("endpoint", subscription.endpoint);
          }
          await subscription.unsubscribe();
        }
      }
      setPushNotificationsEnabled(false);
      setPushNotificationStatus("Daily reward reminders and game invitations are disabled on this device.");
      try { localStorage.setItem("no-teen-notification-prompt-choice", "rejected"); } catch {}
    } catch (error) {
      setPushNotificationStatus(error.message || "Could not disable game notifications.");
    }
  };

  const rejectNotificationPrompt = () => {
    try { localStorage.setItem("no-teen-notification-prompt-choice", "rejected"); } catch {}
    setShowNotificationPrompt(false);
    setPushNotificationStatus("Notifications are off. You can enable them anytime in Settings.");
  };

  const notifyGameInvite = async (client, inviteId) => {
    try {
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ inviteId })
      });
    } catch (error) {
      console.warn("Game invitation push could not be sent:", error?.message || error);
    }
  };

  const signOutSharedAccount = async () => {
    try {
      const client = await getOnlineClientWithoutAuth();
      if (onlineUserRef.current && "serviceWorker" in navigator) {
        try {
          const registration = await navigator.serviceWorker.ready;
          const subscription = await registration.pushManager.getSubscription();
          if (subscription) await client.from("game_push_subscriptions").delete().eq("user_id", onlineUserRef.current.id).eq("endpoint", subscription.endpoint);
        } catch {}
      }
      const { error } = await client.auth.signOut();
      if (error) throw error;
      onlineUserRef.current = null;
      setGoogleUser(null);
      setGuestMode(false);
      setOnlineUsers([]);
      setOnlineInvites([]);
      setUnreadInviteCount(0);
      setInvitationBellOpen(false);
      setOnlineRoom(null);
      onlineRoomSnapshotRef.current = "";
      onlineRoomIdRef.current = null;
      setOnlineStatus("");
      try { ["no-teen-pending-online", "no-teen-game-auth-return", "no-teen-guest-mode"].forEach((key) => window.sessionStorage.removeItem(key)); } catch {}
      setScreen("welcome");
    } catch (error) {
      window.alert(error.message || "Logout failed. Please try again.");
    }
  };

  const beginSharedSignIn = async (provider) => {
    setAuthBusy(true); setAuthError("");
    try {
      const client = await getOnlineClientWithoutAuth();
      const pending = window.sessionStorage.getItem("no-teen-pending-online");
      const redirectUrl = new URL("/", window.location.origin);
      if (shareInviteCode) { redirectUrl.searchParams.set("game", shareInviteGame); redirectUrl.searchParams.set("mode", "online"); redirectUrl.searchParams.set("invite", shareInviteCode); }
      const redirectTo = redirectUrl.toString();
      const { error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo } });
      if (error) throw error;
      if (pending) window.sessionStorage.setItem("no-teen-pending-online", pending);
    } catch (error) {
      setAuthError(error.message || provider + " sign-in could not start.");
      setAuthBusy(false);
    }
  };

  const signInForNoTeen = async () => {
    setOnlineBusy(true);
    setOnlineStatus("");
    try {
      const client = await getOnlineClientWithoutAuth();
      window.sessionStorage.setItem("no-teen-pending-online", "no-teen");
      const { data, error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/?game=no-teen&mode=online`,
          skipBrowserRedirect: true
        }
      });
      if (error) throw error;
      if (!data?.url) throw new Error("Google sign-in URL was not returned.");
      window.sessionStorage.removeItem("no-teen-signup-return");
      window.location.assign(data.url);
    } catch (error) {
      setOnlineStatus(error.message || "Google sign-up could not start. Please try again.");
      setOnlineBusy(false);
    }
  };

  useEffect(() => {
    const onInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredInstallPrompt(null);
      // The browser remains on this page; launch the installed NO TEEN icon to enter the app.
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onInstallPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  // Initialize the shared Supabase browser session before loading NO TEEN's iframe.
  // Both games use the same project, publishable key, origin, and default auth storage.
  useEffect(() => {
    let active = true;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setGoogleUser(null);
      setSharedAuthReady(true);
      return () => { active = false; };
    }
    (async () => {
      try {
        const client = await getOnlineClientWithoutAuth();
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        const user = data.session?.user;
        if (user && ["google", "facebook"].includes(user.app_metadata?.provider)) {
          onlineUserRef.current = user;
          if (active) { setGoogleUser(user); setGuestMode(false); try { window.sessionStorage.removeItem("no-teen-guest-mode"); } catch {} }
        } else if (active) {
          setGoogleUser(null);
        }
      } catch (error) {
        console.warn("Shared game sign-in check:", error?.message || error);
      } finally {
        if (active) setSharedAuthReady(true);
      }
    })();
    return () => { active = false; };
  }, []);

  // A guest session must never remain on an online route, including a direct URL.
  useEffect(() => {
    if (!sharedAuthReady || !guestMode || googleUser) return;
    if (screen === "game" && mode === "online") {
      setMode("local");
      setScreen("modes");
    }
    if (screen === "no-teen-game" && noTeenMode === "online") {
      setNoTeenMode("cpu");
      setScreen("no-teen-modes");
    }
  }, [sharedAuthReady, guestMode, googleUser, screen, mode, noTeenMode]);

  const applyOnlineRoom = (room) => {
    if (!room || room.board_state?.game !== "little-chess") return;
    const snapshotKey = JSON.stringify(room);
    if (snapshotKey === onlineRoomSnapshotRef.current) return;
    onlineRoomSnapshotRef.current = snapshotKey;
    const boardState = room.board_state;
    const variant = boardState.variant === "fun" ? "fun" : "hard";
    const pairKey = room.host_id && room.guest_id ? [room.host_id, room.guest_id].sort().join(":") : "";
    const previousPairLayoutKey = pairKey ? "little-chess-last-online-layout:" + pairKey : "";
    const pendingRoomLayoutKey = pairKey ? "little-chess-pending-room-layout:" + pairKey + ":" + room.id : "";
    let previousPairLayout = null, pendingRoomLayout = null;
    try {
      if (previousPairLayoutKey) previousPairLayout = window.localStorage.getItem(previousPairLayoutKey);
      if (pendingRoomLayoutKey) pendingRoomLayout = window.localStorage.getItem(pendingRoomLayoutKey);
    } catch {}
    const roomLayoutId = variant === "fun" ? "classic" : (boardState.layoutId || (boardState.lastAction ? "classic" : pendingRoomLayout || getLayoutIdForSeed(room.id, previousPairLayout)));
    if (pairKey && variant !== "fun") {
      try {
        if (boardState.layoutId) {
          window.localStorage.setItem(previousPairLayoutKey, roomLayoutId);
          window.localStorage.removeItem(pendingRoomLayoutKey);
        } else if (!boardState.lastAction && !pendingRoomLayout) {
          window.localStorage.setItem(pendingRoomLayoutKey, roomLayoutId);
        }
      } catch {}
    }
    const variantInitial = createInitialState(variant, roomLayoutId);
    const incomingBoard = Array.isArray(boardState.board) ? boardState.board : null;
    const isFreshUnassignedRoom = !boardState.layoutId && !boardState.lastAction && incomingBoard && incomingBoard.filter(Boolean).length === 30;
    const previousOnlineState = onlineGameStateRef.current;
    const sameRoom = onlineRoomIdRef.current === room.id;
    const previousCount = previousOnlineState?.board?.filter(Boolean).length ?? 0;
    const incomingCount = incomingBoard ? incomingBoard.filter(Boolean).length : previousCount;
    if (sameRoom && previousOnlineState && incomingBoard && incomingCount < previousCount) {
      const action = boardState.lastAction;
      if (action?.type === "move" && action.captures?.length) showCapturedPieces(action, previousOnlineState);
    }
    onlineRoomIdRef.current = room.id;
    setOnlineRoom(room);
    setGameVariant(variant);
    let normalizedBoard = isFreshUnassignedRoom ? [...variantInitial.board] : incomingBoard ? [...incomingBoard] : [...variantInitial.board];
    // Preserve compatibility with legacy Hard Mode rooms created before the 31-point layout.
    if (incomingBoard && incomingBoard.length === 35 && boardState.variant !== "hard") {
      const cornerRemap = [[0, 15], [4, 16], [30, 18], [34, 19]];
      for (const [from, preferredTo] of cornerRemap) {
        const piece = normalizedBoard[from];
        if (!piece) continue;
        normalizedBoard[from] = 0;
        const target = normalizedBoard[preferredTo] === 0 ? preferredTo : [15, 16, 18, 19, 17].find((point) => normalizedBoard[point] === 0);
        if (target != null) normalizedBoard[target] = piece;
      }
    }
    setPowerMoveArmed(false);
    setKingKillArmed(false);
    const nextOnlineState = {
      ...variantInitial, board: normalizedBoard,
      turn: room.current_turn === room.host_id ? 1 : 2,
      counts: { 1: Number(boardState.counts?.[1] ?? variantInitial.counts[1]), 2: Number(boardState.counts?.[2] ?? variantInitial.counts[2]) },
      kingPoints: boardState.kingPoints ?? variantInitial.kingPoints,
      kingKillPower: boardState.kingKillPower ?? variantInitial.kingKillPower,
      captureTotals: boardState.captureTotals ?? variantInitial.captureTotals,
      killStreak: boardState.killStreak ?? variantInitial.killStreak
    };
    onlineGameStateRef.current = nextOnlineState;
    setState(nextOnlineState);
    setPowerMoves(boardState.powerMoves ?? { 1: true, 2: true });
    setFunChallenge(boardState.funChallenge ?? (variant === "fun" ? { player: 1, remaining: 3, text: "Surprise: capture one piece in your next 3 turns!" } : null));
    setFunBonuses(boardState.funBonuses ?? { 1: 0, 2: 0 });
    setFunCombos(boardState.funCombos ?? { 1: 0, 2: 0 });
    if (boardState.lastAction?.type === "king-kill") {
      const action = boardState.lastAction;
      const victim = action.player === 1 ? 2 : 1;
      setCaptureFlash([{ point: action.target, player: victim, isKing: true }]);
      clearTimeout(captureTimer.current);
      captureTimer.current = setTimeout(() => setCaptureFlash([]), 3200);
      announceKingKill(`Player ${action.player} used KING KILL power. The opponent King at point ${action.target + 1} was eliminated remotely; no attacking piece moved.`);
      playCaptureCelebration(1, true);
    }
    setHistory([]);
    setSelected(null);
    setDestinations([]);
    if (boardState.lastAction?.type === "move") {
      setLastMove({ ...boardState.lastAction, animationId: Date.now() });
      if (sameRoom && !(boardState.lastAction.captures || []).length) appSound(sound, "move");
    } else {
      setLastMove(null);
    }
    if (room.status === "waiting") setOnlineStatus("Room created. Share this code with your friend and wait for them to join.");
    else if (room.status === "finished" && !room.winner_id) setOnlineStatus("Draw agreed. Any virtual challenge stakes have been refunded.");
    else if (room.status === "finished") setOnlineStatus(room.winner_id === onlineUserRef.current?.id ? "You won the game!" : "The game has finished.");
    else setOnlineStatus(room.current_turn === onlineUserRef.current?.id ? "Your turn." : "Opponent's turn.");
  };
  const watchOnlineRoom = async (room) => {
    const client = supabaseRef.current;
    if (!client || !room?.id) return;
    if (roomPollRef.current) { window.clearInterval(roomPollRef.current); roomPollRef.current = null; }
    if (roomChannelRef.current) await client.removeChannel(roomChannelRef.current);
    const refreshRoom = async () => {
      try {
        const { data, error } = await client.from("game_rooms").select("*").eq("id", room.id).maybeSingle();
        if (error) throw error;
        if (data?.board_state?.game === "little-chess" && onlineRoomIdRef.current === room.id) {
          const current = onlineRoomIdRef.current;
          if (current) applyOnlineRoom(data);
        }
      } catch (error) {
        setOnlineStatus(error.message || "Could not refresh the online room.");
      }
    };
    roomChannelRef.current = client.channel("little-chess-room-" + room.id)
      .on("broadcast", { event: "game-reaction" }, ({ payload }) => {
        if (!payload || payload.userId === onlineUserRef.current?.id) return;
        playReactionTone();
        setOnlineReaction({ ...payload, emoji: payload.kind === "buzz" ? "🥰🔔" : payload.emoji, message: payload.kind === "buzz" ? "BUZZ!" : payload.message, receivedAt: Date.now() });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_rooms", filter: "id=eq." + room.id }, (payload) => {
        if (payload.new?.board_state?.game === "little-chess" && onlineRoomIdRef.current === room.id) applyOnlineRoom(payload.new);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "game_draw_offers", filter: "room_id=eq." + room.id }, async (payload) => {
        const offer = payload.new;
        if (!offer || offer.offered_by === onlineUserRef.current?.id || offer.status !== "pending") return;
        const accept = window.confirm("Your opponent offered a draw. Accept the draw? Any held challenge coins will be refunded.");
        try {
          const { data, error } = await client.rpc("respond_game_draw", { p_room_id: room.id, p_accept: accept });
          if (error) throw error;
          if (accept && data) {
            applyOnlineRoom(data);
            setOnlineStatus("Draw agreed. Both players' challenge coins have been refunded.");
          } else if (!accept) setOnlineStatus("Draw offer declined.");
        } catch (error) { setOnlineStatus(error.message || "Could not respond to the draw offer."); }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_draw_offers", filter: "room_id=eq." + room.id }, (payload) => {
        if (payload.new?.offered_by === onlineUserRef.current?.id && payload.new?.status === "declined") setOnlineStatus("Your opponent declined the draw offer.");
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refreshRoom();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setOnlineStatus("Live connection issue. Checking the room again…");
      });
    // Realtime is primary; this light refresh is a fallback for devices where
    // the database change feed is delayed or unavailable.
    roomPollRef.current = window.setInterval(refreshRoom, 2500);
  };

  const offerLittleChessDraw = async () => {
    if (!onlineRoom?.id || onlineRoom.status !== "playing" || onlineBusy) return;
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      const { error } = await client.rpc("offer_game_draw", { p_room_id: onlineRoom.id });
      if (error) throw error;
      setOnlineStatus("Draw offer sent. Waiting for your opponent to accept or decline.");
    } catch (error) {
      setOnlineStatus(error.message || "Could not send the draw offer.");
    } finally { setOnlineBusy(false); }
  };

  const getLittleChessInviteUrl = () => {
    if (!onlineRoom?.room_code) return "";
    const inviteUrl = new URL("/", window.location.origin);
    inviteUrl.searchParams.set("game", "little-chess");
    inviteUrl.searchParams.set("mode", "online");
    inviteUrl.searchParams.set("invite", onlineRoom.room_code);
    inviteUrl.searchParams.set("host", getOnlineDisplayName(googleUser));
    inviteUrl.searchParams.set("variant", gameVariant);
    return inviteUrl.toString();
  };

  const refreshLittleChessInviteExpiry = async () => {
    const client = await getOnlineClient();
    const { error } = await client.rpc("refresh_game_room_invitation", { p_room_code: onlineRoom?.room_code });
    if (error) throw error;
  };

  const copyLittleChessInvitation = async () => {
    try { await refreshLittleChessInviteExpiry(); }
    catch (error) { setOnlineStatus(error.message || "Could not prepare a fresh invitation."); return; }
    const inviteUrl = getLittleChessInviteUrl();
    if (!inviteUrl) { setOnlineStatus("Your game room is not ready yet."); return; }
    const textToCopy = "Little Chess invitation — room " + onlineRoom.room_code + String.fromCharCode(10) + inviteUrl;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setOnlineStatus("Invitation link and room code copied.");
    } catch {
      window.prompt("Copy this invitation link and room code:", textToCopy);
    }
  };

  const shareLittleChessInvitation = async () => {
    if (!onlineRoom?.room_code) { setOnlineStatus("Your game room is not ready yet."); return; }
    try { await refreshLittleChessInviteExpiry(); }
    catch (error) { setOnlineStatus(error.message || "Could not prepare a fresh invitation."); return; }
    const inviteUrl = new URL(getLittleChessInviteUrl());
    const message = `♟️ ${getOnlineDisplayName(googleUser)} نے آپ کو Little Chess کھیلنے کی دعوت دی ہے! دعوت قبول کرنے کے لیے لنک کھولیں۔`;
    try {
      if (navigator.share) await navigator.share({ title: "Little Chess — Game Invitation", text: message, url: inviteUrl.toString() });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(message + String.fromCharCode(10) + inviteUrl.toString()); setOnlineStatus("Invitation link copied. Send it to your WhatsApp or Facebook friends."); }
      else window.prompt("Copy this game invitation link:", inviteUrl.toString());
    } catch (error) { if (error?.name !== "AbortError") setOnlineStatus("Could not open sharing. Please copy the invitation link."); }
  };

  const createOnlineRoom = async () => {
    setOnlineBusy(true);
    setOnlineStatus("آن لائن مخالف تلاش کیا جا رہا ہے…");
    try {
      const client = await getOnlineClient();
      const { data, error } = await client.rpc("matchmake_little_chess_room", { p_variant: gameVariant });
      if (error) throw error;
      applyOnlineRoom(data);
      await watchOnlineRoom(data);
      setOnlineStatus(data.status === "playing"
        ? "مخالف مل گیا! آپ دونوں ایک ہی روم میں ہیں۔"
        : "آپ کا مشترکہ روم تیار ہے؛ دوسرا کھلاڑی اسی میں شامل ہو جائے گا۔");
    } catch (error) {
      setOnlineStatus(error.message || "Could not find an opponent. Please try again.");
    } finally { setOnlineBusy(false); }
  };

  const createPremiumOnlineRoom = async (premiumBoardId) => {
    setOnlineBusy(true);
    setOnlineStatus("");
    try {
      const client = await getOnlineClient();

      // Reuse this board's existing waiting room after a reload or an interrupted
      // screen transition. This prevents duplicate rooms and restores the invite.
      const { data: existingRooms, error: existingRoomError } = await client
        .from("game_rooms")
        .select("*")
        .eq("host_id", onlineUserRef.current?.id)
        .eq("premium_board_id", premiumBoardId)
        .in("status", ["waiting", "playing"])
        .order("created_at", { ascending: false })
        .limit(1);
      if (existingRoomError) throw existingRoomError;
      const existingPremiumRoom = existingRooms?.[0] || null;
      if (existingPremiumRoom?.status === "playing") {
        throw new Error("اس Premium Board کا میچ پہلے سے جاری ہے۔ پہلے وہ میچ مکمل کریں۔");
      }
      if (existingPremiumRoom?.status === "waiting") {
        applyOnlineRoom(existingPremiumRoom);
        await watchOnlineRoom(existingPremiumRoom);
        setMode("online");
        setScreen("game");
        setPremiumPanelOpen(false);
        setOnlineStatus("آپ کا Premium روم تیار ہے۔ نیچے دیا گیا روم کوڈ اپنے دوست کو بھیجیں۔");
        return;
      }

      // A waiting free room left open in the lobby must not block Premium room creation.
      if (onlineRoom?.status === "waiting") {
        if (onlineRoom.host_id !== onlineUserRef.current?.id || onlineRoom.guest_id) {
          throw new Error("آپ کا ایک دوسرا روم ابھی کھلا ہے۔ پہلے اسے بند کریں، پھر Premium Match شروع کریں۔");
        }
        const { error: cancelError } = await client.rpc("cancel_waiting_little_chess_room", { p_room_id: onlineRoom.id });
        if (cancelError) throw cancelError;
        if (roomPollRef.current) { window.clearInterval(roomPollRef.current); roomPollRef.current = null; }
        if (roomChannelRef.current) {
          await client.removeChannel(roomChannelRef.current);
          roomChannelRef.current = null;
        }
        setOnlineRoom(null);
        onlineRoomSnapshotRef.current = "";
        onlineRoomIdRef.current = null;
        onlineGameStateRef.current = null;
      } else if (onlineRoom?.status === "playing") {
        throw new Error("پہلے موجودہ آن لائن میچ مکمل کریں، پھر Premium Match شروع کریں۔");
      } else if (onlineRoom?.status === "finished") {
        setOnlineRoom(null);
        onlineRoomSnapshotRef.current = "";
        onlineRoomIdRef.current = null;
        onlineGameStateRef.current = null;
      }
      const { data: room, error: createError } = await client.rpc("create_little_chess_room", { p_variant: gameVariant });
      if (createError) throw createError;
      const { data: attached, error: attachError } = await client.rpc("attach_premium_board_to_room", {
        p_room_id: room.id,
        p_premium_board_id: premiumBoardId
      });
      if (attachError) {
        await client.rpc("cancel_waiting_little_chess_room", { p_room_id: room.id }).catch(() => {});
        throw attachError;
      }
      applyOnlineRoom(attached || room);
      await watchOnlineRoom(attached || room);
      setMode("online");
      setScreen("game");
      setPremiumPanelOpen(false);
      setOnlineStatus("آپ کا Premium روم تیار ہے۔ نیچے دیا گیا روم کوڈ اپنے دوست کو بھیجیں۔");
    } catch (error) {
      setOnlineStatus(error.message || "Could not start a Premium room.");
    } finally { setOnlineBusy(false); }
  };

  const joinOnlineRoom = async () => {
    const code = roomCodeInput.trim().toUpperCase();
    if (!/^[A-F0-9]{6}$/.test(code)) { setOnlineStatus("Enter the 6-character room code."); return; }
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      const { data, error } = await client.rpc("join_little_chess_room", { p_room_code: code });
      if (error) throw error;
      applyOnlineRoom(data);
      await watchOnlineRoom(data);
    } catch (error) {
      setOnlineStatus(error.message || "Could not join this room. Check the code and try again.");
    } finally { setOnlineBusy(false); }
  };

  const getOnlineDisplayName = (user) => {
    const meta = user?.user_metadata || {};
    return meta.full_name || meta.name || meta.preferred_username || user?.email?.split("@")[0] || "Player";
  };

  const sendLittleChessInvite = async (target, stakeAmount = coinStakeAmount) => {
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      let room = onlineRoom;
      if (!room || room.status !== "waiting" || room.host_id !== onlineUserRef.current?.id) {
        const { data, error } = await client.rpc("create_little_chess_room", { p_variant: gameVariant });
        if (error) throw error;
        room = data;
        applyOnlineRoom(room);
        await watchOnlineRoom(room);
      }
      if (Number(stakeAmount) > 0 && !Number(room.coin_stake)) {
        const { data: stakedRoom, error: stakeError } = await client.rpc("set_room_coin_stake", { p_room_id: room.id, p_stake: Number(stakeAmount) });
        if (stakeError) throw stakeError;
        room = stakedRoom || room;
        applyOnlineRoom(room);
      }
      const { error: expiryError } = await client.rpc("refresh_game_room_invitation", { p_room_code: room.room_code });
      if (expiryError) throw expiryError;
      const { data: invite, error } = await client.from("game_invites").insert({
        sender_id: onlineUserRef.current.id, recipient_id: target.user_id, room_id: room.id,
        room_code: room.room_code, sender_name: getOnlineDisplayName(onlineUserRef.current), game: "little-chess",
        coin_stake: Number(room.coin_stake) || Number(stakeAmount) || 0
      }).select("id").single();
      if (error) throw error;
      await notifyGameInvite(client, invite.id);
      setOnlineStatus("Invitation sent to " + target.username + ".");
    } catch (error) { setOnlineStatus(error.message || "Could not send the invitation."); }
    finally { setOnlineBusy(false); }
  };

  const respondToLittleChessInvite = async (invite, accept) => {
    if (invite?.created_at && Date.now() - new Date(invite.created_at).getTime() >= 15 * 60 * 1000) {
      setOnlineInvites((items) => items.filter((item) => item.id !== invite.id));
      setOnlineStatus("Invitation expired. Ask your friend to send a new invitation.");
      return;
    }
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      if (accept) {
        // Lock this user to the invitation flow before changing screens, so the
        // lobby auto-match effect cannot race and open a separate waiting room.
        const userId = onlineUserRef.current?.id || googleUser?.id || "";
        if (userId) autoRoomAttemptRef.current = userId;
        setMode("online");
        setScreen("game");
        setOnlineStatus("دعوت قبول ہو گئی ہے؛ گیم بورڈ کھولا جا رہا ہے…");
        const { data, error } = await client.rpc("join_little_chess_room", { p_room_code: invite.room_code });
        if (error) throw error;
        if (!data || data.board_state?.game !== "little-chess" || data.status !== "playing") {
          throw new Error("یہ دعوتی روم شروع نہیں ہو سکا۔ دوست سے نیا دعوت نامہ بھیجنے کو کہیں۔");
        }
        // Force a complete board hydration even if an older lobby snapshot for
        // this room is still cached in the component refs.
        onlineRoomSnapshotRef.current = "";
        onlineRoomIdRef.current = null;
        onlineGameStateRef.current = null;
        applyOnlineRoom(data);
        await watchOnlineRoom(data);
        setGameVariant(data.board_state?.variant === "fun" ? "fun" : "hard");
      }
      const { error } = await client.from("game_invites").update({ status: accept ? "accepted" : "declined" }).eq("id", invite.id).eq("status", "pending");
      if (error) throw error;
      setOnlineInvites((items) => items.filter((item) => item.id !== invite.id));
      setUnreadInviteCount((count) => Math.max(0, count - 1));
      if (accept) setOnlineStatus("You joined " + (invite.sender_name || "the player") + "'s room. Game board is ready.");
    } catch (error) {
      setOnlineStatus(error.message || "Could not respond to the invitation.");
    } finally { setOnlineBusy(false); }
  };

  useEffect(() => {
    if (!sharedAuthReady || !googleUser || pushInviteGame !== "little-chess" || !pushInviteId || !["accept", "decline"].includes(pushInviteAction)) return;
    let active = true;
    (async () => {
      try {
        const client = await getOnlineClient();
        const { data: invite, error } = await client.from("game_invites")
          .select("id,sender_id,room_id,room_code,sender_name,created_at,game")
          .eq("id", pushInviteId).eq("recipient_id", googleUser.id).eq("status", "pending").maybeSingle();
        if (error) throw error;
        if (!active) return;
        if (!invite) {
          setOnlineStatus("This game invitation is no longer available.");
          return;
        }
        await respondToLittleChessInvite(invite, pushInviteAction === "accept");
      } catch (error) {
        if (active) setOnlineStatus(error.message || "Could not process the notification invitation.");
      } finally {
        const url = new URL(window.location.href);
        url.searchParams.delete("pushInvite");
        url.searchParams.delete("pushAction");
        window.history.replaceState(window.history.state, "", url.toString());
      }
    })();
    return () => { active = false; };
  }, [sharedAuthReady, googleUser]);

  const commitOnlineKingKill = async () => {
    if (!onlineRoom || !canPlayOnline || onlineBusy || !state.kingKillPower?.[state.turn]) return;
    const player = state.turn;
    const opponent = player === 1 ? 2 : 1;
    const target = state.kingPoints?.[opponent];
    if (target == null) return;
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      const next = applyKingKillPower(state, player);
      const nextTurnUser = onlineUserRef.current.id === onlineRoom.host_id ? onlineRoom.guest_id : onlineRoom.host_id;
      const { data, error } = await client.rpc("submit_game_move", {
        p_room_id: onlineRoom.id,
        p_move: { type: "king_kill", player, target },
        p_board_state: { game: "little-chess", variant: "hard", layoutId: state.layoutId, board: next.board, counts: next.counts, kingPoints: next.kingPoints, kingKillPower: next.kingKillPower, captureTotals: next.captureTotals, killStreak: next.killStreak, powerMoves, funChallenge, funBonuses, funCombos, lastAction: { type: "king-kill", player, target } },
        p_next_turn: nextTurnUser
      });
      if (error) throw error;
      applyOnlineRoom(data);
      setKingKillArmed(false);
      const winningPlayer = getWinner(next);
      if (winningPlayer) {
        const winnerId = winningPlayer === 1 ? onlineRoom.host_id : onlineRoom.guest_id;
        const { data: finished, error: finishError } = await client.rpc("finish_game_room", { p_room_id: onlineRoom.id, p_winner_id: winnerId, p_natural_finish: true });
        if (finishError) throw finishError;
        if (onlineRoom.premium_board_id) {
          const { error: usageError } = await client.rpc("record_premium_board_match", { p_room_id: onlineRoom.id });
          if (usageError) throw usageError;
        }
        applyOnlineRoom(finished);
      }
      setKingKillArmed(false);
    } catch (error) {
      setOnlineStatus(error.message || "KING KILL could not be synchronized. Please try again.");
    } finally { setOnlineBusy(false); }
  };

  const sendLittleChessReaction = async (message, emoji = "💬", kind = "emoji") => {
    if (!onlineRoom || onlineRoom.status !== "playing" || !roomChannelRef.current || !googleUser) return;
    const now = Date.now();
    if (now - reactionCooldownRef.current < 3000) return;
    reactionCooldownRef.current = now;
    setReactionReady(false);
    window.setTimeout(() => setReactionReady(true), 3000);
    const payload = { message, emoji, kind, sender: getOnlineDisplayName(googleUser), userId: onlineUserRef.current?.id, id: now };
    playReactionTone();
    setOnlineReaction({ ...payload, receivedAt: now });
    try { await roomChannelRef.current.send({ type: "broadcast", event: "game-reaction", payload }); }
    catch (error) { setOnlineStatus(error.message || "Reaction could not be sent."); }
  };

  useEffect(() => {
    if (!onlineRoom || onlineRoom.status !== "playing") { setTurnElapsed(0); return; }
    turnStartedAtRef.current = Date.now();
    setTurnElapsed(0);
    const timer = window.setInterval(() => setTurnElapsed(Math.floor((Date.now() - turnStartedAtRef.current) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [state.turn, onlineRoom?.status, onlineRoom?.updated_at]);

  useEffect(() => {
    if (!onlineReaction) return;
    const timer = window.setTimeout(() => setOnlineReaction(null), 4200);
    return () => window.clearTimeout(timer);
  }, [onlineReaction?.id]);

  const commitOnlineMove = async (move) => {
    if (!onlineRoom || !canPlayOnline || onlineBusy) return;
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      const next = applyCompleteTurn(state, move);
      const player = state.turn;
      const opponent = player === 1 ? 2 : 1;
      const captures = (move.captures || (move.captured != null ? [move.captured] : [])).length;
      const nextPowerMoves = move.powerMove ? { ...powerMoves, [player]: false } : powerMoves;
      const nextFunCombos = state.variant === "fun" ? { ...funCombos, [player]: captures ? (funCombos[player] || 0) + 1 : 0 } : funCombos;
      const nextFunBonuses = state.variant === "fun" && captures ? { ...funBonuses, [player]: (funBonuses[player] || 0) + captures + ((funCombos[player] || 0) >= 1 ? 1 : 0) } : funBonuses;
      let nextFunChallenge = funChallenge;
      if (state.variant === "fun" && funChallenge?.player === player) {
        if (captures) nextFunChallenge = { player: opponent, remaining: 3, text: "Surprise: capture one piece in your next 3 turns!" };
        else if (funChallenge.remaining <= 1) nextFunChallenge = { player: opponent, remaining: 3, text: "New challenge: capture one piece in your next 3 turns!" };
        else nextFunChallenge = { ...funChallenge, remaining: funChallenge.remaining - 1 };
      }
      const nextTurnUser = onlineUserRef.current.id === onlineRoom.host_id ? onlineRoom.guest_id : onlineRoom.host_id;
      const { data, error } = await client.rpc("submit_game_move", {
        p_room_id: onlineRoom.id,
        p_move: { type: "move", from: move.from, to: move.to, path: move.path || [move.to], captures: move.captures || (move.captured != null ? [move.captured] : []), powerMove: Boolean(move.powerMove) },
        p_board_state: { game: "little-chess", variant: state.variant, layoutId: state.layoutId, board: next.board, counts: next.counts, kingPoints: next.kingPoints, kingKillPower: next.kingKillPower, captureTotals: next.captureTotals, killStreak: next.killStreak, powerMoves: nextPowerMoves, funChallenge: nextFunChallenge, funBonuses: nextFunBonuses, funCombos: nextFunCombos, lastAction: { type: "move", player, from: move.from, to: move.to, path: move.path || [move.to], captures: move.captures || (move.captured != null ? [move.captured] : []), powerMove: Boolean(move.powerMove) } },
        p_next_turn: nextTurnUser
      });
      if (error) throw error;
      applyOnlineRoom(data);
      const winningPlayer = getWinner(next);
      if (winningPlayer) {
        const winnerId = winningPlayer === 1 ? onlineRoom.host_id : onlineRoom.guest_id;
        const { data: finished, error: finishError } = await client.rpc("finish_game_room", { p_room_id: onlineRoom.id, p_winner_id: winnerId, p_natural_finish: true });
        if (finishError) throw finishError;
        if (onlineRoom.premium_board_id) {
          const { error: usageError } = await client.rpc("record_premium_board_match", { p_room_id: onlineRoom.id });
          if (usageError) throw usageError;
        }
        applyOnlineRoom(finished);
      }
    } catch (error) {
      setOnlineStatus(error.message || "Move could not be synchronized. Please try again.");
    } finally { setOnlineBusy(false); }
  };

  useEffect(() => () => {
    clearTimeout(aiTimer.current);
    clearTimeout(captureTimer.current);
    clearTimeout(captureCelebrationTimer.current);
    clearTimeout(captureTextTimerRef.current);
    clearTimeout(captureAudioStopTimer.current);
    if (captureAudioRef.current) captureAudioRef.current.pause();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    clearTimeout(kingDeathTimer.current);
    if (roomPollRef.current) window.clearInterval(roomPollRef.current);
    if (roomChannelRef.current && supabaseRef.current) supabaseRef.current.removeChannel(roomChannelRef.current);
    if (presenceChannelRef.current && supabaseRef.current) supabaseRef.current.removeChannel(presenceChannelRef.current);
    if (inviteChannelRef.current && supabaseRef.current) supabaseRef.current.removeChannel(inviteChannelRef.current);
  }, []);

  useEffect(() => {
    if (!sharedAuthReady || !googleUser || !("Notification" in window) || Notification.permission !== "granted") return;
    let active = true;
    (async () => {
      try {
        const client = await getOnlineClient();
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription && active) {
          await persistPushSubscription(client, googleUser, subscription);
          setPushNotificationsEnabled(true);
          setPushNotificationStatus("Daily reward reminders and game invitations are enabled on this device.");
        }
      } catch (error) {
        if (active) setPushNotificationStatus(error.message || "Could not refresh this device's notification registration.");
      }
    })();
    return () => { active = false; };
  }, [sharedAuthReady, googleUser]);

  useEffect(() => {
    if (screen === "game" && mode === "online" && googleUser) setOnlineListOpen(true);
    if (!(googleUser && (screen === "games" || (screen === "game" && mode === "online")))) { setOnlineUsers([]); setOnlineInvites([]); return; }
    let active = true;
    let presenceChannel = null;
    let inviteChannel = null;
    (async () => {
      try {
        const client = await getOnlineClient();
        const user = onlineUserRef.current;
        if (!user || !active) return;
        presenceChannel = client.channel("little-chess-online-users", { config: { presence: { key: user.id } } });
        presenceChannelRef.current = presenceChannel;
        presenceChannel.on("presence", { event: "sync" }, () => {
          if (!active) return;
          const players = Object.values(presenceChannel.presenceState()).flat().map((entry) => ({ user_id: entry.user_id, username: entry.username || "Player" }));
          setOnlineUsers([...new Map(players.map((player) => [player.user_id, player])).values()]);
        });
        presenceChannel.subscribe(async (status) => {
          if (status === "SUBSCRIBED") await presenceChannel.track({ user_id: user.id, username: getOnlineDisplayName(user), online_at: new Date().toISOString() });
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setOnlineStatus("Online players connection failed. Check your internet and retry.");
        });
        const { data, error } = await client.from("game_invites").select("id,sender_id,room_id,room_code,sender_name,created_at,coin_stake").eq("recipient_id", user.id).eq("status", "pending").gte("created_at", new Date(Date.now() - 15 * 60 * 1000).toISOString()).order("created_at", { ascending: false }).limit(10);
        if (error) throw error;
        if (!active) return;
        setOnlineInvites(data || []);
         setUnreadInviteCount((data || []).length);
        // Each effect instance gets its own topic. A stale async effect must
        // never attach Postgres callbacks to a channel already subscribed by
        // a newer lobby instance.
        const inviteTopic = "little-chess-invites-" + user.id + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
        inviteChannel = client.channel(inviteTopic);
        inviteChannel
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "game_invites", filter: "recipient_id=eq." + user.id }, (payload) => {
            if (active && payload.new?.status === "pending") {
               setOnlineInvites((items) => items.some((item) => item.id === payload.new.id) ? items : [payload.new, ...items]);
               setUnreadInviteCount((count) => count + 1);
             }
          })
          .subscribe((status) => { if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setOnlineStatus("Invitation notifications are temporarily unavailable."); });
        inviteChannelRef.current = inviteChannel;
      } catch (error) { if (active) setOnlineStatus(error.message || "Could not load online players and invitations."); }
    })();
    return () => {
      active = false;
      if (presenceChannel && supabaseRef.current) supabaseRef.current.removeChannel(presenceChannel);
      if (inviteChannel && supabaseRef.current) supabaseRef.current.removeChannel(inviteChannel);
      if (presenceChannelRef.current === presenceChannel) presenceChannelRef.current = null;
      if (inviteChannelRef.current === inviteChannel) inviteChannelRef.current = null;
    };
  }, [screen, mode, googleUser]);

  // Create or resume the signed-in player's Little Chess room automatically
  // as soon as the online lobby opens. Guest mode never reaches this route.
  useEffect(() => {
    if (screen !== "game" || mode !== "online" || !googleUser || !sharedAuthReady) return;
    if (pushInviteGame === "little-chess" && pushInviteId && ["accept", "decline"].includes(pushInviteAction)) return;
    if (shareInviteCode && shareInviteGame === "little-chess") {
      const inviteKey = "shared-room:" + shareInviteCode;
      if (autoRoomAttemptRef.current === inviteKey) return;
      autoRoomAttemptRef.current = inviteKey;
      let active = true;
      (async () => {
        try {
          const client = await getOnlineClient();
          const { data, error } = await client.rpc("join_little_chess_room", { p_room_code: shareInviteCode });
          if (error) throw error;
          if (!active) return;
          applyOnlineRoom(data);
          await watchOnlineRoom(data);
          setGameVariant(data.board_state?.variant === "fun" ? "fun" : "hard");
          setOnlineStatus("Invitation accepted. You joined the game room.");
        } catch (error) {
          if (active) { autoRoomAttemptRef.current = ""; setOnlineStatus(error.message || "This invitation is no longer available."); }
        }
      })();
      return () => { active = false; };
    }
    const userId = googleUser.id;
    if (!userId || autoRoomAttemptRef.current === userId) return;
    autoRoomAttemptRef.current = userId;
    let active = true;
    (async () => {
      try {
        const client = await getOnlineClient();
        const { data, error } = await client.rpc("matchmake_little_chess_room", { p_variant: gameVariant });
        if (error) throw error;
        if (!active) return;
        applyOnlineRoom(data);
        await watchOnlineRoom(data);
        if (active) setOnlineStatus(data.status === "playing"
          ? "Opponent found. You are both in the same room."
          : "Shared matchmaking room is ready. Another player will join this same room.");
      } catch (error) {
        if (active) setOnlineStatus(error.message || "Automatic room creation failed. You can retry with Create Room.");
      }
    })();
    return () => { active = false; };
  }, [screen, mode, googleUser, sharedAuthReady, shareInviteCode, shareInviteGame]);

  useEffect(() => {
    if (screen !== "game" || mode !== "online") return;
    let active = true;
    (async () => {
      try {
        const client = await getOnlineClientWithoutAuth();
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        const user = data.session?.user;
        if (user && ["google", "facebook"].includes(user.app_metadata?.provider)) {
          onlineUserRef.current = user;
          if (active) setGoogleUser(user);
        } else if (active) {
          setGoogleUser(null);
        }
      } catch (error) {
        if (active) setOnlineStatus(error.message || "Could not check Google sign-in.");
      }
    })();
    return () => { active = false; };
  }, [screen, mode]);

  useEffect(() => {
    try {
      localStorage.setItem("game-audio-settings", JSON.stringify({ musicOn, effectsOn: sound, touchOn, musicStyle, musicVolume }));
      const frame = document.querySelector('iframe[title="NO TEEN classic game"]');
      frame?.contentWindow?.postMessage({ type: "GAME_AUDIO_SETTINGS", musicOn, effectsOn: sound, touchOn, musicStyle, musicVolume }, window.location.origin);
    } catch {}
  }, [musicOn, sound, touchOn, musicStyle, musicVolume]);

  useEffect(() => {
    if (!touchOn) return;
    const onTap = (event) => {
      const target = event.target?.closest?.("button, input, select, textarea, [role='button']");
      if (!target || target.disabled || target.closest(".settings-panel")) return;
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        let ctx = audioContextRef.current;
        if (!ctx || ctx.state === "closed") { ctx = new AudioContext(); audioContextRef.current = ctx; }
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = "square"; osc.frequency.value = 720;
        gain.gain.setValueAtTime(0.012, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.035);
        osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.04);
      } catch {}
    };
    document.addEventListener("click", onTap, true);
    return () => document.removeEventListener("click", onTap, true);
  }, [touchOn]);

  // Original layered strategy-game soundtrack: warm pads, a melodic arpeggio, bass and a soft pulse.
  useEffect(() => {
    if (screen === "no-teen-game" || !musicOn) return;
    let ctx, timer, resumeOnGesture;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      ctx = new AudioContext();
      const master = ctx.createGain();
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 5200;
      master.gain.value = 0.32 * musicVolume;
      lowpass.connect(master);
      master.connect(ctx.destination);
      const progressions = {
        piano: [[130.81,164.81,196,246.94],[110,130.81,164.81,196],[87.31,110,130.81,164.81],[98,123.47,146.83,196]],
        ambient: [[110,138.59,164.81,207.65],[98,123.47,146.83,185],[82.41,110,130.81,164.81],[92.5,116.54,138.59,185]],
        classic: [[146.83,185,220,261.63],[123.47,146.83,185,220],[98,123.47,146.83,185],[110,138.59,164.81,220]],
        custom: [[146.83,174.61,220,261.63],[130.81,164.81,196,246.94],[110,146.83,174.61,220],[123.47,155.56,196,233.08]]
      };
      const melody = musicStyle === "ambient"
        ? [440,392,329.63,392,493.88,440,392,329.63,349.23,392,440,523.25,493.88,440,392,349.23]
        : musicStyle === "classic"
        ? [587.33,523.25,440,493.88,659.25,587.33,493.88,440,523.25,493.88,392,440,587.33,523.25,440,392]
        : musicStyle === "custom"
          ? [659.25,587.33,523.25,440,493.88,523.25,587.33,659.25,587.33,523.25,493.88,440,392,440,523.25,493.88]
          : [523.25,392,440,329.63,392,493.88,440,392,349.23,440,523.25,587.33,523.25,440,392,349.23];
      const progression = progressions[musicStyle] || progressions.piano;
      const playVoice = (frequency, duration, type, volume, attack = 0.025, release = 0.2, detune = 0) => {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(frequency, now);
        osc.detune.value = detune;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(volume, now + attack);
        gain.gain.setValueAtTime(volume, Math.max(now + attack, now + duration - release));
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain); gain.connect(lowpass);
        osc.start(now); osc.stop(now + duration + 0.03);
      };
      const playPianoNote = (frequency, volume = 0.045) => {
        const now = ctx.currentTime;
        [[1, 0.72], [2, 0.2], [3, 0.07]].forEach(([harmonic, level], index) => {
          const osc = ctx.createOscillator(), gain = ctx.createGain();
          osc.type = index === 2 ? "triangle" : "sine";
          osc.frequency.setValueAtTime(frequency * harmonic, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(volume * level, now + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + (index === 0 ? 0.95 : 0.58));
          osc.connect(gain); gain.connect(lowpass);
          osc.start(now); osc.stop(now + 1);
        });
      };
      let step = 0;
      const tick = () => {
        if (!ctx || ctx.state === "closed") return;
        const beat = step % 16;
        const chord = progression[Math.floor(beat / 4)];
        if (musicStyle === "piano" || musicStyle === "custom") {
          if (beat % 4 === 0) playPianoNote(chord[0] / 2, 0.035);
          if (beat % 2 === 0) playPianoNote(melody[(step / 2) % melody.length], 0.05);
          if (beat % 4 === 2) playPianoNote(chord[2], 0.027);
        } else {
          if (beat % 4 === 0) {
            chord.forEach((note, i) => playVoice(note, 3.75, "sine", i === 0 ? 0.018 : 0.012, 0.8, 1.1, i % 2 ? 3 : -3));
            playVoice([65.41,55,43.65,49][Math.floor(beat / 4)], 1.25, "triangle", 0.045, 0.035, 0.65);
            playVoice(48, 0.22, "sine", 0.025, 0.008, 0.19);
          }
          if (beat % 2 === 0) {
            const note = melody[(step / 2) % melody.length];
            playVoice(note, 0.72, "triangle", 0.052, 0.012, 0.48);
            playVoice(note * 2, 0.42, "sine", 0.009, 0.008, 0.32);
          }
        }
        step = (step + 1) % 64;
      };
      ctx.resume?.().catch(() => {});
      resumeOnGesture = () => { if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {}); };
      document.addEventListener("pointerdown", resumeOnGesture, { once: true, passive: true });
      tick();
      timer = window.setInterval(tick, 250);
    } catch {}
    return () => {
      if (timer) window.clearInterval(timer);
      if (resumeOnGesture) document.removeEventListener("pointerdown", resumeOnGesture);
      if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
    };
  }, [screen, musicOn, musicStyle, musicVolume]);

  useEffect(() => {
    if (screen !== "game" || !isAiTurn || winner || captureLock) return;
    setThinking(true);
    aiTimer.current = setTimeout(() => {
      if (state.kingKillPower?.[2] > 0 && state.kingPoints?.[1] != null && Math.random() < 0.5) {
        setHistory((h) => [...h, state]);
        const kingTarget = state.kingPoints[1];
        const kingNext = applyKingKillPower(state, 2);
        setCaptureFlash([{ point: kingTarget, player: 1, isKing: true }]);
        announceKingKill(`👑 COMPUTER KING KILL! Computer used its earned special power to eliminate your King at point ${kingTarget + 1}. No attacking piece moved.`);
        clearTimeout(captureTimer.current);
        captureTimer.current = setTimeout(() => setCaptureFlash([]), 3200);
        setState(kingNext); setKingKillArmed(false); setThinking(false); setCaptureNotice("👑 KING KILL! Computer eliminated your King from anywhere on the board."); playCaptureCelebration(1, true); appSound(sound, "win");
        return;
      }
      const regularMove = chooseAiMove(state, difficulty);
      const activePoints = state.activePoints || Array.from({ length: state.board.length }, (_, index) => index);
      const legalOptions = getCompleteTurnOptions(state, 2);
      const aiPowerOptions = state.variant === "fun" && powerMoves[2]
        ? activePoints.flatMap((from) => state.board[from] === 2 ? activePoints.filter((to) => state.board[to] === 0 && !legalOptions.some((option) => option.from === from && option.to === to)).map((to) => ({ from, to, captured: null, path: [to], powerMove: true })) : [])
        : [];
      const move = aiPowerOptions.length && (!regularMove || Math.random() < 0.18) ? aiPowerOptions[Math.floor(Math.random() * aiPowerOptions.length)] : regularMove;
      if (!move) {
        setThinking(false);
        return;
      }
      setHistory((h) => [...h, state]);
      showCapturedPieces(move, state);
      setLastMove({ ...move, player: state.turn, animationId: Date.now() });
      const next = applyCompleteTurn(state, move);
      setPowerMoveArmed(false);
      setKingKillArmed(false);
      if (state.variant === "fun") {
        const captures = (move.captures || (move.captured != null ? [move.captured] : [])).length;
        if (move.powerMove) setPowerMoves((current) => ({ ...current, 2: false }));
        setFunCombos((current) => ({ ...current, 2: captures ? current[2] + 1 : 0 }));
        if (captures) setFunBonuses((current) => ({ ...current, 2: current[2] + captures + (funCombos[2] >= 1 ? 1 : 0) }));
        if (funChallenge?.player === 2) {
          if (captures) setFunChallenge({ player: 1, remaining: 3, text: "Surprise: capture one piece in your next 3 turns!" });
          else if (funChallenge.remaining <= 1) setFunChallenge({ player: 1, remaining: 3, text: "New challenge: capture one piece in your next 3 turns!" });
          else setFunChallenge({ ...funChallenge, remaining: funChallenge.remaining - 1 });
        }
      }
      setState(next);
      setThinking(false);
      if (!isCaptureMove(move)) appSound(sound, "move");
      if (getWinner(next)) appSound(sound, "win");
    }, difficulty === "easy" ? 1700 + Math.random() * 700 : difficulty === "medium" ? 2200 + Math.random() * 900 : 2700 + Math.random() * 1100);
  }, [state, isAiTurn, screen, difficulty, winner, sound, powerMoves, funChallenge, funCombos, captureLock]);

  const availableMoves = useMemo(() => {
    if (selected == null || pendingCapture) return [];
    const moves = getCompleteTurnOptions(state, state.turn).filter((move) => move.from === selected);
    if (state.variant !== "fun" || !powerMoveArmed || !powerMoves[state.turn]) return moves;
    const active = state.activePoints || Array.from({ length: state.board.length }, (_, index) => index);
    const special = active.filter((point) => state.board[point] === 0 && !moves.some((move) => move.to === point))
      .map((to) => ({ from: selected, to, captured: null, path: [to], powerMove: true }));
    return [...moves, ...special];
  }, [state, selected, pendingCapture, powerMoveArmed, powerMoves]);

  const captureBoardState = (board) => ({ ...state, board, turn: state.turn });
  const finishHumanTurn = (move, originalState = state) => {
    if (mode === "online") { commitOnlineMove(move); setPendingCapture(null); return; }
    setHistory((h) => [...h, originalState]);
    showCapturedPieces(move, originalState);
    setLastMove({ ...move, player: originalState.turn, animationId: Date.now() });
    const next = applyCompleteTurn(originalState, move);
    setPowerMoveArmed(false);
    setKingKillArmed(false);
    if (originalState.variant === "fun") {
      const player = originalState.turn;
      const opponent = player === 1 ? 2 : 1;
      const captures = (move.captures || (move.captured != null ? [move.captured] : [])).length;
      if (move.powerMove) { setPowerMoves((current) => ({ ...current, [player]: false })); setPowerMoveArmed(false); }
      setFunCombos((current) => ({ ...current, [player]: captures ? current[player] + 1 : 0 }));
      if (captures) setFunBonuses((current) => ({ ...current, [player]: current[player] + captures + (funCombos[player] >= 1 ? 1 : 0) }));
      if (funChallenge?.player === player) {
        if (captures) setFunChallenge({ player: opponent, remaining: 3, text: "Surprise: capture one piece in your next 3 turns!" });
        else if (funChallenge.remaining <= 1) setFunChallenge({ player: opponent, remaining: 3, text: "New challenge: capture one piece in your next 3 turns!" });
        else setFunChallenge({ ...funChallenge, remaining: funChallenge.remaining - 1 });
      }
    }
    setState(next);
    setPendingCapture(null);
    setSelected(null);
    setDestinations([]);
    setCapturingPiece(null);
    if (!isCaptureMove(move)) appSound(sound, "move");
    if (getWinner(next)) appSound(sound, "win");
  };

  const performCaptureStep = (from, to, original = null) => {
    const sourceState = original?.originalState || state;
    const boardNow = original?.board || sourceState.board;
    const step = getCapturesForPiece({ ...sourceState, board: boardNow }, from).find((candidate) => candidate.to === to);
    if (!step) return false;
    const nextBoard = [...boardNow];
    nextBoard[from] = 0;
    nextBoard[step.captured] = 0;
    nextBoard[to] = sourceState.turn;
    const path = [...(original?.path || []), to];
    const captures = [...(original?.captures || []), step.captured];
    const move = { from: original?.from ?? from, to, captured: captures[0], captures, path, piecesCaptured: captures.length };
    const opponent = sourceState.turn === 1 ? 2 : 1;
    const kingWasCaptured = sourceState.kingPoints?.[opponent] === step.captured;
    const continuation = kingWasCaptured ? [] : getCapturesForPiece({ ...sourceState, board: nextBoard }, to);
    if (continuation.length) {
      const nextPending = { originalState: sourceState, board: nextBoard, from: move.from, current: to, path, captures, canContinue: true };
      setPendingCapture(nextPending);
      setSelected(to);
      setCapturingPiece(to);
      // Do not reveal the number or locations of further possible captures.
      setDestinations([]);
      // Captures use the real applause recording instead of a synthetic capture beep.
      return true;
    }
    finishHumanTurn(move, sourceState);
    return true;
  };

  const finishPendingCapture = () => {
    if (!pendingCapture) return;
    const { originalState, from, current, path, captures } = pendingCapture;
    finishHumanTurn({ from, to: current, captured: captures[0], captures, path, piecesCaptured: captures.length }, originalState);
  };

  useEffect(() => {
    if (pendingCapture) return;
    if (selected == null) { setDestinations([]); return; }
    const captureOptions = availableMoves.filter((move) => (move.captures?.length || move.piecesCaptured || 0) > 0);
    if (captureOptions.length) {
      setDestinations([...new Set(captureOptions.map((move) => move.path?.[0] ?? move.to))]);
    } else {
      setDestinations(availableMoves.map((move) => move.to));
    }
  }, [availableMoves, pendingCapture, selected]);

  const handlePoint = (point) => {
    if (winner || kingDeathEffect || thinking || captureLock || isAiTurn || (mode === "online" && !canPlayOnline)) return;
    if (kingKillArmed && state.kingKillPower?.[state.turn] > 0 && state.kingPoints?.[state.turn === 1 ? 2 : 1] === point) {
      if (mode === "online") { commitOnlineKingKill(); return; }
      setHistory((h) => [...h, state]);
      const player = state.turn;
      const opponent = player === 1 ? 2 : 1;
      const target = state.kingPoints[opponent];
      const next = applyKingKillPower(state, player);
      setState(next); setKingKillArmed(false); setSelected(null); setDestinations([]); setCapturingPiece(null);
      setCaptureFlash([{ point: target, player: opponent, isKing: true }]);
      clearTimeout(captureTimer.current);
      captureTimer.current = setTimeout(() => setCaptureFlash([]), 3200);
      announceKingKill(`👑 KING KILL! Player ${player} used the earned special power to eliminate the opponent King at point ${target + 1}. No attacking piece moved.`);
      playCaptureCelebration(1, true); appSound(sound, "win"); return;
    }
    const boardNow = pendingCapture?.board || state.board;
    const piece = boardNow[point];
    const activeFrom = pendingCapture?.current ?? selected;

    if (activeFrom != null) {
      if (pendingCapture) {
        if (performCaptureStep(activeFrom, point, pendingCapture)) return;
      } else {
        const captureOption = availableMoves.find((candidate) =>
          (candidate.captures?.length || candidate.piecesCaptured || 0) > 0 &&
          (candidate.path?.[0] ?? candidate.to) === point
        );
        if (captureOption) { performCaptureStep(activeFrom, point); return; }
        const move = availableMoves.find((candidate) => candidate.to === point && !isCaptureMove(candidate));
        if (move) { finishHumanTurn(move); return; }
      }
    }

    if (!pendingCapture && piece === state.turn) {
      setSelected(point);
      setCapturingPiece(point);
    } else if (!pendingCapture) {
      setSelected(null);
      setCapturingPiece(null);
    }
  };

  const handleSwipe = (from, to) => {
    if (winner || kingDeathEffect || thinking || captureLock || isAiTurn || from === to || (mode === "online" && !canPlayOnline)) return;
    if (pendingCapture) {
      if (from !== pendingCapture.current) return;
      performCaptureStep(from, to, pendingCapture);
      return;
    }
    if (state.board[from] !== state.turn) return;
    const moves = selected === from ? availableMoves : getCompleteTurnOptions(state, state.turn).filter((candidate) => candidate.from === from);
    const captureOption = moves.find((candidate) =>
      (candidate.captures?.length || candidate.piecesCaptured || 0) > 0 &&
      (candidate.path?.[0] ?? candidate.to) === to
    );
    if (captureOption) { performCaptureStep(from, to); return; }
    const move = moves.find((candidate) => candidate.to === to && !isCaptureMove(candidate));
    if (move) finishHumanTurn(move);
    else { setSelected(from); setCapturingPiece(from); }
  };

  const undo = () => {
    if (!history.length) return;
    const previous = history[history.length - 1];
    setState(previous);
    setLastMove(null);
    setHistory((h) => h.slice(0, -1));
    setSelected(null);
    setDestinations([]);
  };

  useEffect(() => {
    if (!googleUser || !onlineRoom?.id || !["playing", "finished"].includes(onlineRoom.status)) {
      setOnlineCoinBalances(null);
      return;
    }
    let active = true;
    (async () => {
      try {
        const client = await getOnlineClient();
        const { data, error } = await client.rpc("get_online_room_coin_balances", { p_room_id: onlineRoom.id });
        if (error) throw error;
        if (active) setOnlineCoinBalances(Array.isArray(data) ? data[0] || null : data || null);
      } catch {
        if (active) setOnlineCoinBalances(null);
      }
    })();
    return () => { active = false; };
  }, [googleUser?.id, onlineRoom?.id, onlineRoom?.host_id, onlineRoom?.guest_id, onlineRoom?.status]);

  const renderInvitationBell = () => googleUser ? (
    <div style={{position:"relative"}}>
                    <div style={{position:"relative"}}>
                      <button className="icon-button" onClick={() => { setInvitationBellOpen((open) => !open); setAccountMenuOpen(false); setUnreadInviteCount(0); }} aria-label="Invitations" title="Invitations" style={{position:"relative",fontSize:21}}>
                        🔔
                        {unreadInviteCount > 0 && <span style={{position:"absolute",top:0,right:0,minWidth:17,height:17,padding:"0 4px",borderRadius:99,background:"#c83d42",color:"white",fontSize:10,fontWeight:800,lineHeight:"17px",textAlign:"center"}}>{unreadInviteCount > 9 ? "9+" : unreadInviteCount}</span>}
                      </button>
                      {invitationBellOpen && <section role="dialog" aria-label="Game invitations" style={{position:"fixed",right:"max(12px, env(safe-area-inset-right, 0px))",top:"calc(env(safe-area-inset-top, 0px) + 76px)",zIndex:1000,width:"min(92vw, 360px)",maxHeight:"calc(100dvh - env(safe-area-inset-top, 0px) - 96px)",overflowY:"auto",overscrollBehavior:"contain",boxSizing:"border-box",padding:14,borderRadius:14,border:"1px solid rgba(218,190,130,.45)",background:"#172b2b",boxShadow:"0 12px 32px rgba(0,0,0,.38)",color:"#f7ecd5"}}>
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:10}}><strong>Daily Rewards &amp; Game Invitations</strong><button className="settings-close" onClick={() => setInvitationBellOpen(false)} aria-label="Close invitations">×</button></div>
                        {onlineInvites.length === 0 ? <p style={{margin:0,fontSize:13,opacity:.8}}>No pending invitations.</p> : onlineInvites.map((invite) => <div className="online-invite-row" key={invite.id} style={{display:"grid",gap:8,padding:"9px 0",borderTop:"1px solid rgba(255,255,255,.12)"}}><span>{invite.sender_name || "A player"} invited you</span><div style={{display:"flex",gap:8}}><button className="online-primary-button" onClick={() => { setInvitationBellOpen(false); respondToLittleChessInvite(invite, true); }} disabled={onlineBusy}>Accept</button><button className="online-secondary-button" onClick={() => respondToLittleChessInvite(invite, false)} disabled={onlineBusy}>Decline</button></div></div>)}
                      </section>}
                    </div>
    </div>
  ) : null;

  const loadCoinWallet = async () => {
    setCoinWalletLoading(true);
    try {
      const client = await getOnlineClient();
      const pakistanDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const [walletResult, transactionResult, itemResult, inventoryResult, dailyClaimResult, equippedResult, achievementResult, referralResult] = await Promise.all([
        client.rpc("get_coin_wallet"),
        client.from("coin_transactions").select("id,amount,balance_type,source,description,created_at").order("created_at", { ascending: false }).limit(12),
        client.from("coin_shop_items").select("id,title,description,category,coin_price").eq("active", true).order("coin_price"),
        client.from("player_inventory").select("item_id"),
        client.from("coin_reward_claims").select("id").eq("reward_type", "daily_login").eq("claim_key", pakistanDay).limit(1),
        client.from("player_equipped_items").select("category,item_id"),
        client.from("player_achievements").select("total_wins,current_win_streak,best_win_streak").maybeSingle(),
        client.rpc("get_my_referral_info")
      ]);
      if (walletResult.error) throw walletResult.error;
      if (transactionResult.error) throw transactionResult.error;
      if (itemResult.error) throw itemResult.error;
      if (inventoryResult.error) throw inventoryResult.error;
      if (dailyClaimResult.error) throw dailyClaimResult.error;
      if (equippedResult.error) throw equippedResult.error;
      if (achievementResult.error) throw achievementResult.error;
      if (referralResult.error) throw referralResult.error;
      setReferralInfo(referralResult.data || null);
      setCoinWallet(walletResult.data);
      setCoinTransactions(transactionResult.data || []);
      setCoinShopItems(itemResult.data || []);
      setCoinInventory((inventoryResult.data || []).map((item) => item.item_id));
      setCoinEquippedItems(equippedResult.data || []);
      setCoinAchievements(achievementResult.data || { total_wins: 0, current_win_streak: 0, best_win_streak: 0 });
      setDailyRewardClaimed((dailyClaimResult.data || []).length > 0);
    } catch (error) {
      setCoinWalletMessage(error.message || "Could not load your coin wallet.");
    } finally {
      setCoinWalletLoading(false);
    }
  };

  const openCoinWallet = async () => {
    setAccountMenuOpen(false);
    if (!googleUser) { setScreen("auth"); return; }
    setCoinWalletOpen(true);
    setCoinWalletMessage("");
    await loadCoinWallet();
  };

  const shareReferralLink = async () => {
    const code = referralInfo?.referral_code;
    if (!code) { setCoinWalletMessage("Your referral code is still loading. Please try again."); return; }
    const link = `${window.location.origin}/?ref=${encodeURIComponent(code)}`;
    const shareData = { title: "Join NO TEEN + Little Chess", text: "Play NO TEEN and Little Chess with me. Join using my referral link:", url: link };
    try {
      if (navigator.share) await navigator.share(shareData);
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(link); setCoinWalletMessage("Referral link copied. Share it with your friends!"); }
      else { window.prompt("Copy your referral link:", link); }
    } catch (error) {
      if (error?.name !== "AbortError") {
        try { await navigator.clipboard.writeText(link); setCoinWalletMessage("Referral link copied. Share it with your friends!"); }
        catch { setCoinWalletMessage("Could not share automatically. Please copy your referral link from the prompt."); }
      }
    }
  };

  const convertReferralCashToCoins = async () => {
    if (coinWalletBusy) return;
    const available = Number(referralInfo?.referral_cash_pkr) || 0;
    const amount = Math.floor(available / 100) * 100;
    if (amount < 100) { setCoinWalletMessage("You need at least Rs.100 referral credit to convert."); return; }
    setCoinWalletBusy(true);
    setCoinWalletMessage("");
    try {
      const client = await getOnlineClient();
      const { data, error } = await client.rpc("convert_referral_cash_to_coins", { p_amount_pkr: amount });
      if (error) throw error;
      setCoinWalletMessage(`Converted Rs.${data.converted_pkr} into ${data.coins_added} coins successfully!`);
      await loadCoinWallet();
    } catch (error) {
      setCoinWalletMessage(error.message || "Referral credit could not be converted.");
    } finally { setCoinWalletBusy(false); }
  };

  const openTournamentMatch = async (matchId, game = "little-chess") => {
    if (!googleUser) { setScreen("auth"); return; }
    if (game === "no-teen") {
      setGamingClubOpen(false);
      setNoTeenTournamentMatchId(matchId);
      setNoTeenMode("online");
      setIframeBuildId((value) => value + 1);
      setScreen("no-teen-game");
      return;
    }
    setOnlineBusy(true);
    setOnlineStatus("");
    try {
      const client = await getOnlineClient();
      const { data: room, error } = await client.rpc("get_gaming_tournament_match_room", { p_match_id: matchId });
      if (error) throw error;
      setGamingClubOpen(false);
      autoRoomAttemptRef.current = googleUser.id;
      setMode("online");
      setGameVariant(room.board_state?.variant === "fun" ? "fun" : "hard");
      onlineRoomSnapshotRef.current = "";
      onlineRoomIdRef.current = null;
      onlineGameStateRef.current = null;
      setScreen("game");
      applyOnlineRoom(room);
      await watchOnlineRoom(room);
      setOnlineStatus("Tournament match opened. Both players are in the same room.");
    } catch (error) {
      setOnlineStatus(error.message || "Could not open the tournament match.");
      window.alert(error.message || "Could not open the tournament match.");
    } finally { setOnlineBusy(false); }
  };

  const challengeClubPlayer = async (player, stakeAmount = 0) => {
    if (!googleUser) { setScreen("auth"); return; }
    autoRoomAttemptRef.current = googleUser.id;
    setGamingClubOpen(false);
    setMode("online");
    setScreen("game");
    await sendLittleChessInvite(player, stakeAmount);
  };

  const openGamingClub = async () => {
    setAccountMenuOpen(false);
    if (!googleUser) { setScreen("auth"); return; }
    setGamingClubOpen(true);
    setClubLeaderboardLoading(true);
    setClubLeaderboardMessage("");
    try {
      const client = await getOnlineClient();
      const { data, error } = await client.rpc("get_gaming_club_leaderboard", { p_limit: 20 });
      if (error) throw error;
      setClubLeaderboard(data || []);
    } catch (error) {
      setClubLeaderboardMessage(error.message || "Leaderboard is temporarily unavailable.");
    } finally {
      setClubLeaderboardLoading(false);
    }
    await loadCoinWallet();
  };

  const claimDailyCoinBonus = async () => {
    if (coinWalletBusy) return;
    setCoinWalletBusy(true);
    setCoinWalletMessage("");
    try {
      const client = await getOnlineClient();
      const { data, error } = await client.rpc("claim_daily_coin_reward");
      if (error) throw error;
      setCoinWallet(data);
      setDailyRewardClaimed(true);
      setCoinWalletMessage(data.claimed ? "Daily bonus: 10 coins added to your wallet!" : "You have already collected today's daily bonus.");
      await loadCoinWallet();
    } catch (error) {
      setCoinWalletMessage(error.message || "Daily reward could not be collected.");
    } finally { setCoinWalletBusy(false); }
  };

  const purchaseCoinItem = async (item) => {
    if (coinWalletBusy) return;
    setCoinWalletBusy(true);
    setCoinWalletMessage("");
    try {
      const client = await getOnlineClient();
      const { data, error } = await client.rpc("purchase_coin_shop_item", { p_item_id: item.id });
      if (error) throw error;
      setCoinWallet(data);
      setCoinWalletMessage(item.title + " unlocked successfully!");
      await loadCoinWallet();
    } catch (error) {
      setCoinWalletMessage(error.message || "This item could not be purchased.");
    } finally { setCoinWalletBusy(false); }
  };

  const toggleCoinItemEquip = async (item) => {
    if (coinWalletBusy || !["profile", "badge"].includes(item.category)) return;
    setCoinWalletBusy(true);
    setCoinWalletMessage("");
    try {
      const client = await getOnlineClient();
      const current = coinEquippedItems.find((entry) => entry.category === item.category);
      let result;
      if (current?.item_id === item.id) {
        result = await client.from("player_equipped_items").delete().eq("category", item.category);
      } else {
        result = await client.from("player_equipped_items").upsert(
          { category: item.category, item_id: item.id, user_id: googleUser.id, equipped_at: new Date().toISOString() },
          { onConflict: "user_id,category" }
        );
      }
      if (result.error) throw result.error;
      setCoinWalletMessage(current?.item_id === item.id ? item.title + " unequipped." : item.title + " equipped!");
      await loadCoinWallet();
    } catch (error) {
      setCoinWalletMessage(error.message || "This item could not be equipped.");
    } finally { setCoinWalletBusy(false); }
  };

  useEffect(() => {
    let active = true;
    const loadMatchCosmetics = async () => {
      if (!googleUser || mode !== "online" || !onlineRoom || !["playing", "finished"].includes(onlineRoom.status)) {
        if (active) setMatchEquippedItems([]);
        return;
      }
      const playerIds = [onlineRoom.host_id, onlineRoom.guest_id].filter(Boolean);
      if (!playerIds.length) return;
      try {
        const client = await getOnlineClient();
        const { data, error } = await client.from("player_equipped_items").select("user_id,category,item_id").in("user_id", playerIds);
        if (error) throw error;
        if (active) setMatchEquippedItems(data || []);
      } catch (error) {
        console.warn("Could not load match profile cosmetics:", error);
        if (active) setMatchEquippedItems([]);
      }
    };
    loadMatchCosmetics();
    return () => { active = false; };
  }, [googleUser?.id, mode, onlineRoom?.id, onlineRoom?.status, onlineRoom?.host_id, onlineRoom?.guest_id]);

  const getPlayerCosmetic = (userId, category) => matchEquippedItems.find((item) => item.user_id === userId && item.category === category)?.item_id || (userId === googleUser?.id ? coinEquippedItems.find((item) => item.category === category)?.item_id : null);

  const renderMatchPlayerIdentity = (userId, fallbackName, pieceClass) => {
    const frame = getPlayerCosmetic(userId, "profile");
    const champion = getPlayerCosmetic(userId, "badge") === "champion_badge";
    const frameColor = frame === "gold_profile_frame" ? "#f4d58c" : frame === "silver_profile_frame" ? "#d7e0e8" : "transparent";
    return <div className="match-player-identity">
      <div className="match-player-avatar" style={{borderColor:frameColor,boxShadow:frame ? "0 0 0 2px rgba(218,190,130,.22),0 0 12px rgba(218,190,130,.22)" : "none"}}><span className={`mini-piece ${pieceClass}`} /></div>
      <div className="player-info-copy"><strong>{fallbackName} {champion && <span className="match-champion-badge" title="Champion Badge">🏆</span>}</strong></div>
    </div>;
  };

  const renderAccountMenu = () => (
    <div style={{position:"relative",marginLeft:"auto",display:"flex",alignItems:"center",gap:8}}>
      <button type="button" className="icon-button" aria-label="Settings" title="Settings" onClick={() => { setAccountMenuOpen(false); setSettingsOpen(true); }} style={{width:42,height:42,flexShrink:0}}>⚙</button>
      <button className="signup-user-chip" onClick={() => { setAccountMenuOpen((open) => !open); setInvitationBellOpen(false); }} aria-expanded={accountMenuOpen} aria-label="Open player menu" style={{cursor:"pointer",border:"1px solid rgba(218,190,130,.45)",background:"rgba(255,255,255,.07)",color:"inherit",display:"flex",alignItems:"center",gap:8,maxWidth:190}}>
        <span style={{width:32,height:32,borderRadius:"50%",display:"grid",placeItems:"center",background:"#d9b86f",color:"#172b42",fontWeight:900,flexShrink:0}}>{(googleUser ? getOnlineDisplayName(googleUser) : "Guest").trim().charAt(0).toUpperCase() || "U"}</span>
        <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{googleUser ? getOnlineDisplayName(googleUser) : "Guest"} ▾</span>
      </button>
      {accountMenuOpen && <section role="menu" aria-label="Player menu" style={{position:"fixed",right:"max(12px, env(safe-area-inset-right, 0px))",top:"calc(env(safe-area-inset-top, 0px) + 76px)",zIndex:1200,width:"min(92vw, 340px)",maxHeight:"calc(100dvh - env(safe-area-inset-top, 0px) - 96px)",overflowY:"auto",padding:14,borderRadius:16,border:"1px solid rgba(218,190,130,.5)",background:"#172b2b",boxShadow:"0 14px 36px rgba(0,0,0,.42)",color:"#f7ecd5"}}>
        <div style={{display:"flex",alignItems:"center",gap:10,padding:"4px 2px 13px",borderBottom:"1px solid rgba(255,255,255,.14)",marginBottom:8}}>
          <span style={{width:42,height:42,borderRadius:"50%",display:"grid",placeItems:"center",background:"#d9b86f",color:"#172b42",fontWeight:900,fontSize:18,border:coinEquippedItems.some((entry) => entry.category === "profile" && entry.item_id === "silver_profile_frame")?"3px solid #d7e0e8":coinEquippedItems.some((entry) => entry.category === "profile" && entry.item_id === "gold_profile_frame")?"3px solid #f4d58c":"2px solid transparent",boxShadow:coinEquippedItems.some((entry) => entry.category === "profile")?"0 0 0 2px rgba(218,190,130,.25)":"none"}}>{(googleUser ? getOnlineDisplayName(googleUser) : "Guest").trim().charAt(0).toUpperCase() || "U"}</span>
          <span><strong>{googleUser ? getOnlineDisplayName(googleUser) : "Guest Player"} {coinEquippedItems.some((entry) => entry.category === "badge" && entry.item_id === "champion_badge") && <span title="Champion Badge" style={{color:"#f2d69b"}}>🏆</span>}</strong><small style={{display:"block",opacity:.7}}>Player account</small></span>
        </div>
        <button className="setting-row" role="menuitem" style={{width:"100%",background:"transparent",border:0,color:"inherit",textAlign:"left",cursor:"pointer"}} onClick={openCoinWallet}>🪙 Coin Wallet</button>
        <button className="setting-row" role="menuitem" style={{width:"100%",background:"transparent",border:0,color:"inherit",textAlign:"left",cursor:"pointer"}} onClick={() => { setAccountMenuOpen(false); setSettingsOpen(true); }}>⚙ Settings</button>
        <button className="setting-row" role="menuitem" style={{width:"100%",background:"transparent",border:0,color:"inherit",textAlign:"left",cursor:"pointer"}} onClick={() => { setAccountMenuOpen(false); handleAppUpdate(); }} disabled={appUpdating}>↻ {appUpdating ? "Updating…" : "Update app"}</button>
        {googleUser?.app_metadata?.is_admin === true && <button className="setting-row" role="menuitem" style={{width:"100%",background:"transparent",border:0,color:"#f2d69b",textAlign:"left",cursor:"pointer",fontWeight:800}} onClick={openAdminAnalytics}>📊 Admin Analytics Dashboard</button>}
        {googleUser && <button className="setting-row" role="menuitem" style={{width:"100%",background:"transparent",border:0,color:"inherit",textAlign:"left",cursor:"pointer"}} onClick={() => { setAccountMenuOpen(false); signOutSharedAccount(); }}>⇥ Log out</button>}
        <div style={{padding:"8px 0 5px",borderTop:"1px solid rgba(255,255,255,.14)",marginTop:6}}>
          <small style={{display:"block",padding:"2px 10px 6px",opacity:.7,fontWeight:700,letterSpacing:".06em"}}>INFORMATION</small>
          {[
            ["about","ⓘ About Us"],
            ["privacy","🔒 Privacy Policy"],
            ["terms","📄 Terms & Conditions"],
            ["contact","✉ Contact Us"]
          ].map(([key,label]) => <button key={key} className="setting-row" role="menuitem" style={{width:"100%",background:"transparent",border:0,color:"inherit",textAlign:"left",cursor:"pointer"}} onClick={() => { setAccountMenuOpen(false); setLegalPage(key); }}>{label}</button>)}
        </div>
      </section>}
      {legalPage && (() => {
        const pages = {
          about: {
            title: "About Us",
            intro: "NO TEEN Games brings NO TEEN and Little Chess together in one easy-to-use game app.",
            sections: [
              ["Our games", "Play locally on one device or challenge the computer. Online multiplayer features require an internet connection and an account."],
              ["One app, two games", "Both games are available from the same NO TEEN app and share one installation."],
              ["Fair play", "Please respect other players, use invitations responsibly and do not misuse online features."]
            ]
          },
          privacy: {
            title: "Privacy Policy",
            intro: "This policy explains the information used when you play NO TEEN and Little Chess.",
            sections: [
              ["Account information", "If you sign in for online play, the authentication provider and our connected game services process account identifiers and basic profile details needed to identify your player account."],
              ["Online gameplay", "Room codes, player names, invitations, match activity and related game data may be processed to provide online multiplayer, invitations and player lists."],
              ["Device storage", "The app may store preferences such as sound settings and installation or session information on your device. The service worker may cache app files to support loading and offline play."],
              ["Notifications", "Push notifications are optional. If you allow them, the app may use a push subscription to deliver game invitations. You can turn notifications off in your device or app settings."],
              ["Advertising and analytics", "Advertising and analytics are not currently represented as active features in this app. If these services are added, this policy must be updated to identify the providers and explain their data practices before activation."],
              ["Sharing and retention", "We do not state that personal information is sold. Information is processed by the authentication, hosting and database providers used to operate the game, subject to their own policies. Data may be retained as long as needed to operate and secure online features."],
              ["Children and safety", "If you are under the age required to consent to online services in your country, use online account features with a parent or guardian's permission. Do not share private or sensitive information in player names or invitations."],
              ["Your choices", "You can play available local modes without signing in. You may stop using online features, sign out, or disable notifications. Requests about account data should be made through the account or service provider used for sign-in."]
            ]
          },
          terms: {
            title: "Terms & Conditions",
            intro: "By using NO TEEN or Little Chess, you agree to use the games responsibly and follow these terms.",
            sections: [
              ["Use of the games", "The games are provided for personal entertainment. You must not attempt to disrupt the service, interfere with other players, exploit bugs, or access accounts or rooms without permission."],
              ["Online play", "Online rooms, invitations and matchmaking depend on internet connectivity and service availability. We cannot guarantee uninterrupted access, delivery of every invitation, or that another player will be available."],
              ["Fair conduct", "Do not use offensive, misleading, threatening or impersonating player names. Do not spam invitations or harass other players."],
              ["Availability and changes", "Features may be updated, changed or temporarily unavailable to maintain or improve the games. We will aim to preserve game progress where technically possible, but online match data may not always be recoverable."],
              ["Advertising and purchases", "If advertising or paid features are introduced, their availability, pricing and applicable terms will be shown before use or purchase. No paid feature is offered by this policy itself."],
              ["Disclaimer", "The games are provided on an as-available basis. To the extent permitted by law, we disclaim warranties that the service will always be uninterrupted or error-free."],
              ["Contact and updates", "These terms may be updated when the games or their services change. Continued use after an update means you accept the revised terms."]
            ]
          },
          contact: {
            title: "Contact Us",
            intro: "We welcome questions, bug reports and feedback about NO TEEN and Little Chess.",
            sections: [
              ["What to include", "When reporting a problem, mention which game you were playing, your device and browser, what you expected to happen, and what happened instead. Do not send passwords, verification codes or private account details."],
              ["Support contact", "For support, questions and bug reports, email rana.aqib.0870@gmail.com. Do not send passwords, verification codes or private account details."]
            ]
          }
        };
        const page = pages[legalPage];
        if (!page) return null;
        return <div className="settings-backdrop" style={{zIndex:1400}} onClick={() => setLegalPage(null)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-label={page.title} onClick={(e) => e.stopPropagation()} style={{width:"min(94vw,620px)",maxHeight:"min(82dvh,760px)",overflowY:"auto"}}>
            <div className="settings-heading"><h2>{page.title}</h2><button className="settings-close" onClick={() => setLegalPage(null)} aria-label="Close">×</button></div>
            <p style={{lineHeight:1.65,opacity:.92}}>{page.intro}</p>
            {page.sections.map(([heading,body]) => <section key={heading} style={{marginTop:14}}>
              <h3 style={{fontSize:15,margin:"0 0 5px",color:"#e4c987"}}>{heading}</h3>
              <p style={{fontSize:13,lineHeight:1.65,margin:0,opacity:.9}}>{body}</p>
            </section>)}
            <p style={{fontSize:11,opacity:.65,marginTop:18}}>NO TEEN Games · Privacy and support information</p>
          </section>
        </div>;
      })()}
      {coinWalletOpen && <div role="presentation" onClick={() => setCoinWalletOpen(false)} style={{position:"fixed",inset:0,zIndex:1600,background:"rgba(2,8,20,.82)",display:"grid",placeItems:"center",padding:"max(8px, env(safe-area-inset-top)) 10px max(8px, env(safe-area-inset-bottom))",backdropFilter:"blur(5px)"}}>
        <section role="dialog" aria-modal="true" aria-label="Coin wallet" onClick={(event) => event.stopPropagation()} style={{width:"min(100%,480px)",maxHeight:"calc(100dvh - 24px)",minHeight:0,overflowY:"auto",overscrollBehavior:"contain",boxSizing:"border-box",WebkitOverflowScrolling:"touch",border:"1px solid rgba(218,190,130,.55)",borderRadius:22,padding:16,background:"linear-gradient(155deg,#1b3152,#0b1729)",color:"#f7f0df",boxShadow:"0 24px 70px rgba(0,0,0,.5)"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}>
            <div><small style={{color:"#e7cb91",letterSpacing:".08em",fontWeight:800}}>NO TEEN + LITTLE CHESS</small><h2 style={{margin:"4px 0 0",color:"#f2d69b"}}>🪙 Coin Wallet</h2></div>
            <button className="settings-close" onClick={() => setCoinWalletOpen(false)} aria-label="Close wallet">×</button>
          </div>
          {coinWalletLoading && !coinWallet ? <p style={{padding:20,textAlign:"center"}}>Loading your wallet…</p> : <>
            <div style={{marginTop:14,padding:16,borderRadius:16,background:"linear-gradient(135deg,#d9b86f,#a77b3e)",color:"#172b42"}}>
              <small style={{fontWeight:800}}>TOTAL COINS · SHARED ACROSS BOTH GAMES</small>
              <div style={{fontSize:34,fontWeight:900,margin:"5px 0"}}>🪙 {coinWallet?.total_coins ?? 0}</div>
              <div style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:12,fontWeight:700}}>
                <span>Free earned: {coinWallet?.earned_coins ?? 0}</span><span>Purchased: {coinWallet?.purchased_coins ?? 0}</span>
              </div>
            </div>
            <div style={{marginTop:12,padding:13,border:"1px solid rgba(218,190,130,.3)",borderRadius:14,background:"rgba(255,255,255,.05)"}}>
              <strong style={{color:"#f2d69b"}}>🎁 Daily login reward</strong>
              <p style={{fontSize:13,opacity:.82,margin:"5px 0 10px"}}>Collect 10 free coins once per day. Win an online match to earn 25 coins; reach 3 wins for +50 coins and 10 wins for +100 coins.</p>
              <button className="coin-wallet-action" style={{width:"100%",minHeight:46,borderRadius:11,border:"1px solid #f3d99d",background:dailyRewardClaimed?"rgba(115,190,139,.18)":"linear-gradient(135deg,#f2d99d,#c59b55)",color:dailyRewardClaimed?"#9ce0ae":"#14243b",fontWeight:900,fontSize:15,boxShadow:dailyRewardClaimed?"none":"0 5px 16px rgba(0,0,0,.22)",cursor:dailyRewardClaimed?"default":"pointer",opacity:coinWalletBusy?0.75:1}} onClick={claimDailyCoinBonus} disabled={dailyRewardClaimed || coinWalletBusy || coinWalletLoading}>{coinWalletBusy ? "Please wait…" : dailyRewardClaimed ? "✓ Collected Today" : "🎁 Collect 10 Daily Coins"}</button>
            </div>
            <div style={{marginTop:12,padding:13,border:"1px solid rgba(218,190,130,.3)",borderRadius:14,background:"rgba(255,255,255,.05)"}}>
              <strong style={{color:"#f2d69b"}}>👥 Invite Friends · Earn Rs.100</strong>
              <p style={{fontSize:13,opacity:.82,margin:"6px 0 10px"}}>Share your personal referral link. When a new player joins through your link and completes their first online match, you receive Rs.100 Referral Cash. The new player receives the normal 500 starter coins. Referral credit is for in-game coin conversion only; it is not withdrawable cash.</p>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:10}}>
                <span style={{fontSize:13}}>Your code: <strong style={{color:"#f2d69b",letterSpacing:".12em"}}>{referralInfo?.referral_code || "Loading…"}</strong></span>
                <span style={{fontSize:12,opacity:.8}}>Successful: {referralInfo?.referral_count ?? 0} · Pending: {referralInfo?.pending_referrals ?? 0}</span>
              </div>
              <div style={{padding:12,borderRadius:12,background:"rgba(218,190,130,.12)",border:"1px solid rgba(218,190,130,.35)",marginBottom:10}}>
                <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}>
                  <strong style={{color:"#f2d69b"}}>💵 Referral Cash Wallet</strong>
                  <strong style={{fontSize:20,color:"#f2d69b"}}>Rs.{referralInfo?.referral_cash_pkr ?? 0}</strong>
                </div>
                <small style={{display:"block",opacity:.8,marginTop:4}}>Conversion rate: Rs.100 = 1,000 coins · shared by both games.</small>
                <button className="coin-wallet-action" style={{width:"100%",minHeight:44,marginTop:10,borderRadius:11,border:"1px solid #f3d99d",background:"linear-gradient(135deg,#f2d99d,#c59b55)",color:"#14243b",fontWeight:900,fontSize:14,opacity:(Number(referralInfo?.referral_cash_pkr)||0)>=100?1:.55}} onClick={convertReferralCashToCoins} disabled={(Number(referralInfo?.referral_cash_pkr)||0)<100 || coinWalletBusy || coinWalletLoading}>🪙 Convert to Coins</button>
              </div>
              <button className="coin-wallet-action" style={{width:"100%",minHeight:44,borderRadius:11,border:"1px solid #f3d99d",background:"linear-gradient(135deg,#f2d99d,#c59b55)",color:"#14243b",fontWeight:900,fontSize:14}} onClick={shareReferralLink} disabled={!referralInfo?.referral_code || coinWalletLoading}>🔗 Share My Referral Link</button>
            </div>
            <div style={{marginTop:12,padding:13,border:"1px solid rgba(218,190,130,.3)",borderRadius:14,background:"rgba(255,255,255,.05)"}}>
              <strong style={{color:"#f2d69b"}}>🏆 Match Achievements</strong>
              <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8,marginTop:10,textAlign:"center"}}>
                <div><b style={{display:"block",fontSize:22,color:"#f2d69b"}}>{coinAchievements?.total_wins ?? 0}</b><small>Wins</small></div>
                <div><b style={{display:"block",fontSize:22,color:"#f2d69b"}}>{coinAchievements?.current_win_streak ?? 0}</b><small>Win streak</small></div>
                <div><b style={{display:"block",fontSize:22,color:"#f2d69b"}}>{coinAchievements?.best_win_streak ?? 0}</b><small>Best streak</small></div>
              </div>
              <p style={{fontSize:12,opacity:.78,margin:"10px 0 0"}}>Every verified online Little Chess win: +25 coins · 3 total wins: +50 bonus · 10 total wins: +100 bonus.</p>
            </div>
            <div style={{marginTop:15}}>
              <h3 style={{color:"#f2d69b",margin:"0 0 9px"}}>🛍️ Coin Shop · Special Items</h3>
              <div style={{display:"grid",gap:8}}>
                {coinShopItems.map((item) => {
                  const owned = coinInventory.includes(item.id);
                  return <div key={item.id} style={{padding:11,borderRadius:12,border:"1px solid rgba(255,255,255,.13)",display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
                    <div style={{minWidth:0}}><strong>{item.title}</strong><small style={{display:"block",opacity:.7,marginTop:3}}>{item.description}</small><small style={{color:"#e7cb91"}}>🪙 {item.coin_price} coins</small></div>
                    <button className="coin-wallet-action" style={{minWidth:88,minHeight:42,flexShrink:0,borderRadius:10,border:"1px solid #e8ca8b",padding:"7px 12px",background:owned?"rgba(115,190,139,.16)":"linear-gradient(135deg,#f2d99d,#c59b55)",color:owned?"#9ce0ae":"#14243b",fontWeight:850,boxShadow:owned?"none":"0 4px 12px rgba(0,0,0,.18)",cursor:owned?"default":"pointer"}} disabled={owned || coinWalletBusy || coinWalletLoading} onClick={() => purchaseCoinItem(item)}>{owned ? "Owned" : "Unlock"}</button>
                  </div>;
                })}
              </div>
            </div>
            <div style={{marginTop:14,padding:13,borderRadius:14,border:"1px solid rgba(218,190,130,.3)",background:"rgba(255,255,255,.035)"}}>
              <h3 style={{color:"#f2d69b",margin:"0 0 5px"}}>✨ My Equipped Items</h3>
              <p style={{fontSize:12,opacity:.72,margin:"0 0 10px"}}>Choose a profile frame and champion badge. Your selection is saved to your account and shared across both games.</p>
              {coinInventory.length === 0 ? <p style={{fontSize:12,opacity:.7,margin:0}}>Unlock an item from the shop to equip it here.</p> : coinShopItems.filter((item) => coinInventory.includes(item.id)).map((item) => {
                const supported = ["profile","badge"].includes(item.category);
                const equipped = coinEquippedItems.some((entry) => entry.category === item.category && entry.item_id === item.id);
                return <div key={item.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"8px 0",borderTop:"1px solid rgba(255,255,255,.09)"}}>
                  <div style={{minWidth:0}}><strong style={{fontSize:13}}>{item.title}</strong><small style={{display:"block",fontSize:11,opacity:.65}}>{supported ? (equipped ? "Currently equipped" : "Ready to equip") : "Visual effect coming in a later update"}</small></div>
                  {supported ? <button className="coin-wallet-action" disabled={coinWalletBusy || coinWalletLoading} onClick={() => toggleCoinItemEquip(item)} style={{minWidth:100,minHeight:38,borderRadius:9,border:"1px solid #e8ca8b",background:equipped?"rgba(115,190,139,.18)":"linear-gradient(135deg,#f2d99d,#c59b55)",color:equipped?"#9ce0ae":"#14243b",fontWeight:850}}>{equipped ? "✓ Equipped" : "Equip"}</button> : <span style={{fontSize:11,color:"#e7cb91"}}>Coming soon</span>}
                </div>;
              })}
            </div>
            <div style={{marginTop:15,padding:13,borderRadius:14,border:"1px solid rgba(218,190,130,.25)"}}>
              <h3 style={{color:"#f2d69b",margin:"0 0 7px"}}>💳 Coin Packages</h3>
              <p style={{fontSize:12,opacity:.8,margin:"0 0 8px"}}>Paid coin packages will be enabled only after approved billing and store-policy setup.</p>
              {[[500,"Rs 100"],[1200,"Rs 200"],[3000,"Rs 450"],[7000,"Rs 900"]].map(([amount,price]) => <div key={amount} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"7px 0",borderTop:"1px solid rgba(255,255,255,.1)"}}><span>{amount.toLocaleString()} coins</span><span style={{color:"#e7cb91"}}>{price}</span><button className="coin-wallet-action" disabled style={{minWidth:90,minHeight:38,borderRadius:9,border:"1px solid rgba(232,202,139,.5)",background:"rgba(218,190,130,.12)",color:"#e5d2a6",fontWeight:750,opacity:.75}}>Coming soon</button></div>)}
            </div>
            <div style={{marginTop:15}}>
              <h3 style={{color:"#f2d69b",margin:"0 0 7px"}}>Recent Wallet Activity</h3>
              {coinTransactions.length === 0 ? <p style={{fontSize:12,opacity:.7}}>No coin activity yet.</p> : coinTransactions.map((transaction) => <div key={transaction.id} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"7px 0",borderTop:"1px solid rgba(255,255,255,.1)",fontSize:12}}><span>{transaction.description}<small style={{display:"block",opacity:.6}}>{new Date(transaction.created_at).toLocaleString()}</small></span><strong style={{color:transaction.amount>0?"#72d69a":"#f1b4a7",whiteSpace:"nowrap"}}>{transaction.amount>0?"+":""}{transaction.amount}</strong></div>)}
            </div>
          </>}
          {coinWalletMessage && <p role="status" style={{margin:"12px 0 0",padding:10,borderRadius:10,background:"rgba(255,255,255,.08)",fontSize:13}}>{coinWalletMessage}</p>}
          <p style={{fontSize:11,opacity:.65,margin:"12px 0 0"}}>Coins are virtual game points only. They cannot be withdrawn, transferred or exchanged for cash.</p>
        </section>
      </div>}
    </div>
  );

  if (screen === "install") {
    return (
      <main className="app-shell menu-screen signup-screen" style={{minHeight:"100svh",display:"grid",placeItems:"center",padding:"24px"}}>
        <section className="signup-card" style={{width:"min(100%,420px)",textAlign:"center",border:"1px solid rgba(225,194,133,.55)",boxShadow:"0 24px 70px rgba(0,0,0,.35)"}}>
          <div className="signup-emblem"><span>NT</span><i>♟</i></div>
          <p className="eyebrow">ONE APP · ONE ICON · TWO GAMES</p>
          <h2>{shareInviteCode ? "YOU’RE INVITED TO PLAY" : "INSTALL THIS GAME"}</h2>
          <p>{shareInviteCode ? `${shareInviteHost} invited you to ${shareInviteGame === "no-teen" ? "NO TEEN" : "Little Chess"} (${shareInviteVariant}). Room code: ${shareInviteCode}. Accept to join their online match.` : "Install this game and continue with this app"}</p>
          <button className="signup-google-button" onClick={installApp} disabled={isInstalled} style={{width:"100%"}}>{isInstalled ? "✓ App Already Installed" : "⬇ Install This Game"}</button>
          {shareInviteCode && <div style={{marginTop:16,padding:14,borderRadius:14,background:"rgba(218,190,130,.12)",border:"1px solid rgba(225,194,133,.45)"}}>
            <strong>🎮 Game Invitation</strong>
            <p style={{lineHeight:1.6}}>{shareInviteHost} نے آپ کو {shareInviteGame === "no-teen" ? "NO TEEN" : "Little Chess"} ({shareInviteVariant}) کے آن لائن میچ میں مدعو کیا ہے۔ Room code: {shareInviteCode}</p>
            <button className="signup-google-button" style={{width:"100%",marginBottom:8}} onClick={() => { try { window.sessionStorage.setItem("no-teen-share-invite-accepted", shareInviteCode); } catch {} if (shareInviteGame === "no-teen") { setNoTeenMode("online"); setScreen("no-teen-game"); } else { setMode("online"); setScreen("game"); } }}>✓ Accept & Join</button>
            <button className="online-secondary-button" style={{width:"100%"}} onClick={() => { try { window.sessionStorage.removeItem("no-teen-share-invite-accepted"); } catch {} const cleanUrl = new URL(window.location.href); cleanUrl.searchParams.delete("invite"); window.history.replaceState(window.history.state, "", cleanUrl.toString()); setScreen("welcome"); }}>Decline Invitation</button>
          </div>}
          {!deferredInstallPrompt && <small style={{display:"block",marginTop:12}}>اگر انسٹال کا پیغام نہ کھلے تو براؤزر کے ⋮ مینو میں Install app یا Add to Home screen منتخب کریں۔</small>}
          <p style={{marginTop:20,marginBottom:0}}>
            <a href="/" onClick={(event) => { event.preventDefault(); setScreen("welcome"); }} style={{color:"inherit",textDecoration:"underline",textUnderlineOffset:"4px",cursor:"pointer"}}>Continue with this app</a>
          </p>
        </section>
      </main>
    );
  }

  // Keep the sign-in portal hidden until the persisted Supabase session has been restored.
  // A returning player should never see Sign Up flash briefly during app startup.
  if ((screen === "welcome" || screen === "auth") && !sharedAuthReady) {
    return (
      <main className="app-shell menu-screen signup-screen" style={{ minHeight: "100svh", display: "grid", placeItems: "center", padding: 24 }}>
        <section className="signup-card" style={{ width: "min(100%, 420px)", textAlign: "center" }}>
          <div className="signup-emblem"><span>NT</span><i>♟</i></div>
          <p className="eyebrow">ONE ACCOUNT · TWO GAMES</p>
          <h2>Welcome Back</h2>
          <p>آپ کا محفوظ اکاؤنٹ چیک ہو رہا ہے…</p>
          <div className="signup-loading" role="status" aria-live="polite">Checking your saved account…</div>
        </section>
      </main>
    );
  }

  if (screen === "welcome") {
    return (
      <main className="app-shell menu-screen signup-screen">
        <header className="topbar signup-topbar">
          <div className="brand-mark">NT</div>
          <div><h1>NO TEEN Games</h1><p>نو ترین گیمز</p></div>
           <button className="update-button" onClick={handleAppUpdate} disabled={appUpdating}>{appUpdating ? "Updating…" : "↻ Update"}</button>
        </header>
        <section className="signup-card signup-portal">
          <div className="signup-emblem"><span>NT</span><i>♟</i></div>
          <p className="eyebrow">ONE ACCOUNT · TWO GAMES</p>
          <h2>Welcome to Game Hub</h2>
          <p>ایک ہی اکاؤنٹ سے NO TEEN اور Little Chess کھیلیں۔ آن لائن کھیلنے کے لیے Google یا Facebook سے جاری رکھیں۔</p>
          <div className="signup-provider-list">
            <button className="signup-google-button" onClick={() => beginSharedSignIn("google")} disabled={authBusy}>
              <span className="google-g">G</span>{authBusy ? "Connecting…" : "Continue with Google"}
            </button>
            <button className="signup-facebook-button" onClick={() => beginSharedSignIn("facebook")} disabled={authBusy}>
              <span className="facebook-f">f</span>{authBusy ? "Connecting…" : "Continue with Facebook"}
            </button>
          </div>
          {authError && <div role="alert" className="signup-status">{authError}</div>}
          <div className="signup-divider"><span>OR</span></div>
          <button className="signup-guest-button" onClick={() => { setGuestMode(true); try { window.sessionStorage.setItem("no-teen-guest-mode", "1"); } catch {} setScreen("games"); }}>Play as Guest <span>→</span></button>
          <div className="signup-benefits">
            <span>✓ Local play without login</span>
            <span>✓ One login for both games</span>
          </div>
          <small>Signing in creates an account automatically if you are new. Existing players can use the same button to log in.</small>
        </section>
        {showNotificationPrompt && <div className="settings-backdrop" style={{zIndex:11000}} role="presentation">
          <section className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="notificationPromptTitle" style={{maxWidth:380}}>
            <div className="settings-heading"><h2 id="notificationPromptTitle">Enable Daily Reward Reminders?</h2></div>
            <p style={{lineHeight:1.55}}>Get a daily reminder at 8:00 AM (Pakistan time) to open NO TEEN + Little Chess and collect your 10 free coins. Game invitations will also appear, even when the app is closed.</p>
            <div style={{display:"flex",gap:10,marginTop:18}}>
              <button className="online-secondary-button" style={{flex:1}} onClick={rejectNotificationPrompt}>Reject</button>
              <button className="signup-google-button" style={{flex:1}} onClick={enableGameNotifications}>Allow</button>
            </div>
          </section>
        </div>}
        <p className="signup-footer">NO TEEN <span>•</span> LITTLE CHESS</p>
      </main>
    );
  }

  if (screen === "auth") {
    return (
      <main className="app-shell menu-screen signup-screen">
        <header className="topbar"><button className="icon-button" onClick={() => setScreen("welcome")} aria-label="Back">{icons.back}</button><div><h1>Account</h1><p>ایک بار لاگ اِن کریں</p></div></header>
        <section className="signup-card">
          <div className="signup-emblem">NT</div><h2>Login / Sign Up</h2>
          <p>Google یا Facebook سے اپنا اکاؤنٹ استعمال کریں۔ اس کے بعد آپ براہِ راست Games صفحے پر پہنچ جائیں گے۔</p>
          <button className="signup-google-button" onClick={() => beginSharedSignIn("google")} disabled={authBusy}><span className="google-g">G</span>{authBusy ? "Connecting…" : "Continue with Google"}</button>
          <button className="online-secondary-button" style={{width:"100%",marginTop:10}} onClick={() => beginSharedSignIn("facebook")} disabled={authBusy}>Continue with Facebook</button>
          {authError && <div role="alert" className="signup-status">{authError}</div>}
          <small>Facebook OAuth must be enabled in the connected Supabase project's authentication providers for this button to complete sign-in.</small>
        </section>
      </main>
    );
  }


  if (screen === "admin-analytics") {
    if (googleUser?.app_metadata?.is_admin !== true) return <main className="app-shell menu-screen"><section style={{padding:24,color:"white"}}><h2>Access denied</h2><button className="online-secondary-button" onClick={() => setScreen("games")}>Back</button></section></main>;
    const metrics = [
      ["Visitors", analyticsData?.visitors, "Unique sessions"],
      ["App opens", analyticsData?.app_opens, "App launch events"],
      ["PWA installs", analyticsData?.installs, "Install events recorded on supported browsers"],
      ["Active players", analyticsData?.active_players, "Signed-in players in last 24 hours"],
      ["Online matches", analyticsData?.online_matches, "Completed online matches"],
      ["Referrals", analyticsData?.referrals, "Referral records in last 30 days"],
      ["Referral rewards", analyticsData?.referral_rewards_pkr == null ? null : `Rs. ${analyticsData.referral_rewards_pkr}`, "Rewarded referral cash"]
    ];
    return <main className="app-shell menu-screen">
      <header className="topbar"><button className="icon-button" onClick={() => setScreen("games")} aria-label="Back">←</button><div><h1>Admin Analytics</h1><p>Private dashboard · Last 30 days</p></div></header>
      <section style={{width:"min(100% - 28px,720px)",margin:"18px auto",color:"#f7ecd5"}}>
        {analyticsLoading && <p>Loading live analytics…</p>}
        {analyticsError && <p role="alert" style={{color:"#ffb6a8"}}>{analyticsError}</p>}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:12}}>
          {metrics.map(([label,value,note]) => <article key={label} style={{padding:16,borderRadius:14,border:"1px solid rgba(218,190,130,.35)",background:"rgba(255,255,255,.06)"}}><small style={{opacity:.76}}>{label}</small><div style={{fontSize:26,fontWeight:900,color:"#f2d69b",margin:"5px 0"}}>{value ?? "—"}</div><small style={{opacity:.65}}>{note}</small></article>)}
        </div>
        <h3 style={{marginTop:24}}>Daily activity</h3>
        <div style={{overflowX:"auto",border:"1px solid rgba(218,190,130,.25)",borderRadius:12}}>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:13,minWidth:420}}><thead><tr>{["Date","Visitors","App opens","Installs"].map(x=><th key={x} style={{padding:10,textAlign:"left",borderBottom:"1px solid rgba(255,255,255,.16)"}}>{x}</th>)}</tr></thead><tbody>{(analyticsData?.daily || []).map(day=><tr key={day.day}>{[day.day,day.visitors,day.opens,day.installs].map((x,i)=><td key={i} style={{padding:10,borderBottom:"1px solid rgba(255,255,255,.08)"}}>{x}</td>)}</tr>)}</tbody></table>
        </div>
        <p style={{fontSize:12,opacity:.68,lineHeight:1.5,marginTop:14}}>Google search impressions and clicks are available separately in Google Search Console. Browser PWA install events are best-effort; exact Play Store downloads and uninstalls require Google Play Console.</p>
        <button
          type="button"
          className="admin-analytics-refresh"
          onClick={refreshAdminAnalytics}
          disabled={analyticsLoading}
          aria-busy={analyticsLoading}
        >
          <span className={analyticsLoading ? "admin-analytics-refresh-icon is-spinning" : "admin-analytics-refresh-icon"} aria-hidden="true">↻</span>
          {analyticsLoading ? "Refreshing data…" : "Refresh data"}
        </button>
      </section>
    </main>;
  }

  if (screen === "games") {
    return (
      <main className="app-shell menu-screen">
        {settingsOpen && <div className="settings-backdrop" onClick={() => setSettingsOpen(false)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-label="Sound settings" onClick={(e) => e.stopPropagation()}>
            <div className="settings-heading"><h2>⚙ Settings</h2><button className="settings-close" onClick={() => setSettingsOpen(false)}>×</button></div>
            <label className="setting-row"><span><strong>Background Music</strong><small>Soft continuous game melody</small></span><input type="checkbox" checked={musicOn} onChange={(e) => setMusicOn(e.target.checked)} /></label>
            <label className="setting-row"><span><strong>Sound Effects</strong><small>Moves, captures and game events</small></span><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /></label>
            <label className="setting-row"><span><strong>Touch Sounds</strong><small>Button taps and typing-style clicks</small></span><input type="checkbox" checked={touchOn} onChange={(e) => setTouchOn(e.target.checked)} /></label>
            <label className="setting-track"><span><strong>Background Melody</strong><small>Choose the tune for the whole app</small></span><select value={musicStyle} onChange={(e) => setMusicStyle(e.target.value)}><option value="piano">1. Original Piano Melody</option><option value="custom">2. Custom Piano Melody</option></select></label>
             <label className="setting-track"><span><strong>Music Volume</strong><small>{Math.round(musicVolume * 100)}%</small></span><input type="range" min="0" max="100" value={Math.round(musicVolume * 100)} onChange={(e) => setMusicVolume(Number(e.target.value) / 100)} style={{width:"100%"}} /></label>
            <div className="setting-row"><span><strong>Daily Rewards &amp; Game Invitations</strong><small>{pushNotificationStatus}</small></span><button className={pushNotificationsEnabled ? "online-secondary-button" : "signup-google-button"} style={{width:"auto",minHeight:38,padding:"8px 14px",flexShrink:0}} onClick={pushNotificationsEnabled ? disableGameNotifications : enableGameNotifications}>{pushNotificationsEnabled ? "Disable" : "Enable"}</button></div>
          </section>
        </div>}
        <header className="topbar">
          <div className="brand-mark" aria-label={googleUser ? getOnlineDisplayName(googleUser) : "NO TEEN"}>{googleUser ? (getOnlineDisplayName(googleUser).trim().charAt(0).toUpperCase() || "U") : "NT"}</div>
          <div><h1>NO TEEN Games</h1><p>نو ترین گیمز</p></div>
          {renderInvitationBell()}
          {renderAccountMenu()}
        </header>
        <div style={{padding:"0 16px",margin:"10px auto 0",width:"min(100%,720px)",boxSizing:"border-box"}}>
          <button type="button" onClick={openCoinWallet} aria-label="Open shared Coin Wallet" style={{width:"100%",minHeight:58,display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"10px 15px",borderRadius:15,border:"1px solid rgba(218,190,130,.55)",background:"linear-gradient(110deg,rgba(217,184,111,.19),rgba(255,255,255,.045))",color:"inherit",textAlign:"left",cursor:"pointer",boxShadow:"0 5px 16px rgba(0,0,0,.13)"}}>
            <span style={{display:"flex",alignItems:"center",gap:11,minWidth:0}}>
              <span aria-hidden="true" style={{width:38,height:38,flexShrink:0,display:"grid",placeItems:"center",borderRadius:12,background:"linear-gradient(145deg,#f2d99d,#bd914d)",color:"#172b42",fontSize:21}}>🪙</span>
              <span style={{display:"grid",gap:2,minWidth:0}}><strong style={{fontSize:14,color:"#f2d69b"}}>Coin Wallet</strong><small style={{fontSize:11,opacity:.72}}>Shared across NO TEEN & Little Chess</small></span>
            </span>
            <span aria-hidden="true" style={{fontSize:21,color:"#e7cb91",flexShrink:0}}>›</span>
          </button>
        </div>
        <section className="mode-hero">
          <div className="hero-board game-choice-art" aria-hidden="true">
            <span className="gold-piece" /><span className="navy-piece" /><span className="gold-piece" /><span className="navy-piece" />
          </div>
          <p className="eyebrow">CHOOSE YOUR GAME</p>
          <h2>Select a Game</h2>
          <p className="game-choice-subtitle">دو گیمز میں سے ایک منتخب کریں</p>
          <button className="update-button" style={{marginTop:12}} onClick={installApp} disabled={isInstalled} aria-label="Install NO TEEN app">{isInstalled ? "✓ App Installed" : "⬇ Install NO TEEN App"}</button>
        </section>

        <section className="mode-list" style={{margin:"0 auto 16px",width:"min(100%,560px)"}}>
          <button type="button" onClick={openGamingClub} aria-label="Open Gaming Club">
            <span className="mode-icon">🏆</span>
            <span><strong>NO TEEN Gaming Club</strong><small>Shared wallet, player levels and champions leaderboard</small></span>
            <span className="chevron">›</span>
          </button>
          <button type="button" onClick={() => setPracticeAchievementsOpen(true)} aria-label="View Practice Achievements">
            <span className="mode-icon">🏆</span>
            <span><strong>Practice Achievements</strong><small>View your NO TEEN and Little Chess practice wins</small></span>
            <span className="chevron">›</span>
          </button>
        </section>
        {practiceAchievementsOpen && <div className="settings-backdrop" onClick={() => setPracticeAchievementsOpen(false)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-label="Practice Achievements" onClick={(event) => event.stopPropagation()} style={{width:"min(94vw,520px)",maxHeight:"min(82dvh,680px)",overflowY:"auto"}}>
            <div className="settings-heading"><h2>🏆 Practice Achievements</h2><button className="settings-close" onClick={() => setPracticeAchievementsOpen(false)} aria-label="Close practice achievements">×</button></div>
            <small style={{display:"block",opacity:.7,marginBottom:12}}>Saved on this device</small>
            <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:9}}>
              <div style={{padding:10,borderRadius:11,background:"rgba(255,255,255,.05)"}}><b style={{display:"block",fontSize:21,color:"#f2d69b"}}>{practiceAchievements.littleChessComputer}</b><small>Little Chess · Computer wins</small></div>
              <div style={{padding:10,borderRadius:11,background:"rgba(255,255,255,.05)"}}><b style={{display:"block",fontSize:21,color:"#f2d69b"}}>{practiceAchievements.littleChessPlayer1}</b><small>Little Chess · Player 1 wins</small></div>
              <div style={{padding:10,borderRadius:11,background:"rgba(255,255,255,.05)"}}><b style={{display:"block",fontSize:21,color:"#f2d69b"}}>{practiceAchievements.littleChessPlayer2}</b><small>Little Chess · Player 2 wins</small></div>
              <div style={{padding:10,borderRadius:11,background:"rgba(255,255,255,.05)"}}><b style={{display:"block",fontSize:21,color:"#f2d69b"}}>{practiceAchievements.noTeenComputer}</b><small>NO TEEN · Computer wins</small></div>
              <div style={{padding:10,borderRadius:11,background:"rgba(255,255,255,.05)"}}><b style={{display:"block",fontSize:21,color:"#f2d69b"}}>{practiceAchievements.noTeenPlayer1}</b><small>NO TEEN · Player 1 wins</small></div>
              <div style={{padding:10,borderRadius:11,background:"rgba(255,255,255,.05)"}}><b style={{display:"block",fontSize:21,color:"#f2d69b"}}>{practiceAchievements.noTeenPlayer2}</b><small>NO TEEN · Player 2 wins</small></div>
            </div>
            <small style={{display:"block",marginTop:12,opacity:.65}}>Practice trophies only — offline games do not add Wallet Coins.</small>
          </section>
        </div>}

        {gamingClubOpen && <div className="settings-backdrop" onClick={() => setGamingClubOpen(false)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-label="NO TEEN Gaming Club" onClick={(event) => event.stopPropagation()} style={{width:"min(94vw,560px)",maxHeight:"min(88dvh,760px)",overflowY:"auto",background:"linear-gradient(155deg,#1b3152,#0b1729)",color:"#f7f0df",border:"1px solid rgba(218,190,130,.55)"}}>
            <div className="settings-heading"><h2 style={{color:"#f2d69b"}}>🏆 NO TEEN Gaming Club</h2><button className="settings-close" onClick={() => setGamingClubOpen(false)} aria-label="Close Gaming Club">×</button></div>
            <p style={{fontSize:12,opacity:.76,margin:"0 0 12px"}}>One player account · One shared wallet · NO TEEN + Little Chess</p>
            <button type="button" onClick={() => { setGamingClubOpen(false); openCoinWallet(); }} style={{width:"100%",padding:15,borderRadius:14,border:"1px solid rgba(218,190,130,.5)",background:"linear-gradient(135deg,#d9b86f,#a77b3e)",color:"#172b42",textAlign:"left",fontWeight:850,cursor:"pointer"}}><small style={{display:"block",letterSpacing:".06em"}}>YOUR SHARED COIN WALLET</small><strong style={{display:"block",fontSize:28,marginTop:3}}>🪙 {coinWallet?.total_coins ?? 0} Coins</strong><small>Tap to view daily rewards, shop and wallet history</small></button>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8,marginTop:12}}><div style={{padding:11,borderRadius:12,background:"rgba(255,255,255,.06)",textAlign:"center"}}><b style={{display:"block",fontSize:22,color:"#f2d69b"}}>{coinAchievements?.total_wins ?? 0}</b><small>Total wins</small></div><div style={{padding:11,borderRadius:12,background:"rgba(255,255,255,.06)",textAlign:"center"}}><b style={{display:"block",fontSize:22,color:"#f2d69b"}}>{coinAchievements?.current_win_streak ?? 0}</b><small>Win streak</small></div><div style={{padding:11,borderRadius:12,background:"rgba(255,255,255,.06)",textAlign:"center"}}><b style={{display:"block",fontSize:22,color:"#f2d69b"}}>{(coinAchievements?.total_wins ?? 0) >= 100 ? "Legend" : (coinAchievements?.total_wins ?? 0) >= 50 ? "Champion" : (coinAchievements?.total_wins ?? 0) >= 20 ? "Master" : (coinAchievements?.total_wins ?? 0) >= 5 ? "Expert" : "Rookie"}</b><small>Player level</small></div></div>
            <div style={{marginTop:16}}><h3 style={{color:"#f2d69b",margin:"0 0 8px"}}>🌟 All-time Champions</h3>{clubLeaderboardLoading ? <p style={{fontSize:13,opacity:.75}}>Loading leaderboard…</p> : clubLeaderboard.length ? clubLeaderboard.map((player) => <div key={String(player.player_rank) + "-" + player.player_name} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"9px 4px",borderTop:"1px solid rgba(255,255,255,.1)"}}><span style={{minWidth:0}}><b style={{color:player.player_rank <= 3 ? "#f2d69b" : "inherit"}}>{player.player_rank <= 3 ? ["🥇","🥈","🥉"][Number(player.player_rank)-1] : "#" + player.player_rank} {player.player_name}</b><small style={{display:"block",opacity:.65}}>Best streak: {player.best_win_streak}</small></span><strong style={{whiteSpace:"nowrap",color:"#f2d69b"}}>{player.total_wins} wins</strong></div>) : <p style={{fontSize:13,opacity:.75}}>Champions will appear here after verified online wins.</p>}{clubLeaderboardMessage && <p role="status" style={{fontSize:12,color:"#f2c4a7"}}>{clubLeaderboardMessage}</p>}</div>
            <GamingClubActivities getClient={getOnlineClient} user={googleUser} onlinePlayers={onlineUsers} onChallenge={challengeClubPlayer} onOpenMatch={openTournamentMatch} />
            <p style={{fontSize:11,opacity:.62,margin:"12px 0 0"}}>Coins are virtual game points only. No cash betting, withdrawals or cash exchange.</p>
          </section>
        </div>}
        {googleUser && !guestMode && <section className="mode-list see-online-list">
          <button onClick={() => setSeeOnlineOpen(true)}>
            <span className="mode-icon">●</span>
            <span><strong>See Online</strong><small>Find online players and invite friends</small></span>
            <span className="chevron">›</span>
          </button>
        </section>}
        {seeOnlineOpen && googleUser && <div className="settings-backdrop" onClick={() => setSeeOnlineOpen(false)}>
          <section className="settings-panel online-room-panel" role="dialog" aria-modal="true" aria-label="Online players" onClick={(e) => e.stopPropagation()}>
            <div className="settings-heading"><h2>Online Players</h2><button className="settings-close" onClick={() => setSeeOnlineOpen(false)} aria-label="Close online players">×</button></div>
            <p style={{margin:"0 0 12px",opacity:.8,fontSize:13}}>See who is online and send an invitation to play.</p>
            <div className="online-users-panel">
              {onlineUsers.filter((player) => player.user_id !== googleUser.id).length === 0
                ? <p>No other players are online right now. Ask your friends to sign in and keep this page open.</p>
                : onlineUsers.filter((player) => player.user_id !== googleUser.id).map((player) => <div className="online-user-row" key={player.user_id}>
                  <span>● {player.username}</span>
                  <button className="online-secondary-button" onClick={() => sendLittleChessInvite(player)} disabled={onlineBusy}>{onlineBusy ? "Sending…" : "Invite"}</button>
                </div>)}
            </div>
            {onlineStatus && <div role="status" className="online-status-message">{onlineStatus}</div>}
          </section>
        </div>}
        <section className="mode-list game-choice-list">
          <button className="game-choice-card" onClick={() => setScreen("no-teen-modes")}>
            <span className="game-board-icon" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /><i /></span>
            <span><strong>NO TEEN — نو ترین</strong><small>Classic Nine Men's Morris</small></span>
            <span className="chevron">›</span>
          </button>
          <button className="game-choice-card" onClick={() => setScreen("modes")}>
            <span className="chess-choice-icon" aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false"><path d="M24 5.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM18.5 20.5c-1.1 4.2-2.7 7.2-5.8 10.2l-2.2 2.1v3.1h27v-3.1l-2.2-2.1c-3.1-3-4.7-6-5.8-10.2h-11ZM9 39v3.5h30V39H9Z"/></svg></span>
            <span><strong>Little Chess — لٹل شطرنج</strong><small>Play with a friend or computer</small></span>
            <span className="chevron">›</span>
          </button>
        </section>
      </main>
    );
  }

  if (screen === "modes") {
    return (
      <main className="app-shell menu-screen">
        <header className="topbar">
          <button
            className="online-secondary-button little-chess-back-menu-button"
            onClick={() => setScreen("games")}
            aria-label="Back to application menu"
            style={{ minHeight: 42, padding: "8px 12px", flexShrink: 0 }}
          >
            ← Back to Menu
          </button>
          <div>
            <h1>Little Chess</h1>
            <p>لٹل شطرنج</p>
          </div>
          <button className="icon-button" onClick={() => setSound((v) => !v)} aria-label="Toggle sound">
            {sound ? icons.sound : icons.mute}
          </button>
          {renderAccountMenu()}
        </header>

        <section className="mode-hero">
          <div className="hero-board little-chess-hero" aria-hidden="true">
            {Array.from({ length: 30 }).map((_, i) => (
              <span key={i} className={i < 15 ? "gold-piece" : "navy-piece"} />
            ))}
          </div>
          <p className="eyebrow">CHILDHOOD CLASSIC</p>
          <h2>Choose a game mode</h2>
        </section>

        <section className="variant-picker" aria-label="Choose Little Chess variant">
          <button className={gameVariant === "hard" ? "variant-card active" : "variant-card"} onClick={() => { setGameVariant("hard"); setState(createInitialState("hard")); }}>
            <strong>Hard Mode</strong><span>15 pieces each · 31 points</span><small>Longer, strategic classic match</small>
          </button>
          <button className={gameVariant === "fun" ? "variant-card active" : "variant-card"} onClick={() => { setGameVariant("fun"); setState(createInitialState("fun")); setPowerMoves({1:true,2:true}); setPowerMoveArmed(false); setFunChallenge({player:1,remaining:3,text:"Surprise: capture one piece in your next 3 turns!"}); setFunBonuses({1:0,2:0}); setFunCombos({1:0,2:0}); }}>
            <strong>Fun Mode ✨</strong><span>12 pieces each · 25 points</span><small>Power move, surprise challenges & bonuses</small>
          </button>
        </section>

        {difficultyPickerOpen && <div className="settings-backdrop" onClick={() => setDifficultyPickerOpen(false)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-label="Choose computer level" onClick={(event) => event.stopPropagation()}>
            <div className="settings-heading"><h2>Choose Computer Level</h2><button className="settings-close" onClick={() => setDifficultyPickerOpen(false)} aria-label="Close">×</button></div>
            <p style={{lineHeight:1.55,opacity:.85}}>The level changes the computer's strength and, in Hard Mode, the board's point layout.</p>
            <div style={{display:"grid",gap:10,marginTop:14}}>
              <button className="difficulty-option difficulty-easy" onClick={() => { setDifficultyPickerOpen(false); startGame("ai", "easy"); }}>Easy</button>
              <button className="difficulty-option difficulty-medium" onClick={() => { setDifficultyPickerOpen(false); startGame("ai", "medium"); }}>Medium</button>
              <button className="difficulty-option difficulty-hard" onClick={() => { setDifficultyPickerOpen(false); startGame("ai", "hard"); }}>Hard</button>
            </div>
          </section>
        </div>}
        <section className="mode-list">
          {!guestMode && <button onClick={() => startGame("online")}>
            <span className="mode-icon">↗</span>
            <span><strong>Play Online</strong><small>{gameVariant === "fun" ? "Fun Mode · 12 pieces · 25 points · Power Move & challenges" : "Hard Mode · 15 pieces · 31 points · King Kill power"}</small></span>
            <span className="chevron">›</span>
          </button>}
          <button onClick={() => startGame("local")}>
            <span className="mode-icon">2P</span>
            <span><strong>Local 2 Players</strong><small>{gameVariant === "fun" ? "Fun Mode · 12 pieces · 25 points" : "Hard Mode · 15 pieces · 31 points"}</small></span>
            <span className="chevron">›</span>
          </button>
          <button onClick={() => setDifficultyPickerOpen(true)}>
            <span className="mode-icon">AI</span>
            <span><strong>Play vs Computer</strong><small>{gameVariant === "fun" ? "12 pieces · Power Move · Surprise challenges" : "15 pieces · 31 points · Easy, Medium or Hard"}</small></span>
            <span className="chevron">›</span>
          </button>
          <button onClick={() => setScreen("rules")}>
            <span className="mode-icon">؟</span>
            <span><strong>Rules & Help</strong><small>English & Urdu</small></span>
            <span className="chevron">›</span>
          </button>
        </section>
      </main>
    );
  }

  if (screen === "no-teen-modes") {
    if (!sharedAuthReady) {
      return (
        <main className="app-shell menu-screen signup-screen">
          <header className="topbar"><div className="brand-mark">NT</div><div><h1>NO TEEN</h1><p>نو ترین</p></div><button className="update-button" onClick={handleAppUpdate} disabled={appUpdating} aria-label="Check for app updates">{appUpdating ? "Updating…" : "↻ Update"}</button>
        </header>
          <section className="signup-card"><div className="signup-emblem">NT</div><h2>Welcome to NO TEEN</h2><p>اپنے Google اکاؤنٹ سے رجسٹر ہوں اور کھیل شروع کریں۔</p><div className="signup-loading">اکاؤنٹ چیک ہو رہا ہے…</div></section>
        </main>
      );
    }
    return (
      <main className="app-shell menu-screen">
        {settingsOpen && <div className="settings-backdrop" onClick={() => setSettingsOpen(false)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-label="Sound settings" onClick={(e) => e.stopPropagation()}>
            <div className="settings-heading"><h2>⚙ Settings</h2><button className="settings-close" onClick={() => setSettingsOpen(false)}>×</button></div>
            <label className="setting-row"><span><strong>Background Music</strong><small>Soft continuous game melody</small></span><input type="checkbox" checked={musicOn} onChange={(e) => setMusicOn(e.target.checked)} /></label>
            <label className="setting-row"><span><strong>Sound Effects</strong><small>Moves, captures and game events</small></span><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /></label>
            <label className="setting-row"><span><strong>Touch Sounds</strong><small>Button taps and typing-style clicks</small></span><input type="checkbox" checked={touchOn} onChange={(e) => setTouchOn(e.target.checked)} /></label>
            <label className="setting-track"><span><strong>Background Melody</strong><small>Choose the tune for the whole app</small></span><select value={musicStyle} onChange={(e) => setMusicStyle(e.target.value)}><option value="piano">1. Original Piano Melody</option><option value="custom">2. Custom Piano Melody</option></select></label>
             <label className="setting-track"><span><strong>Music Volume</strong><small>{Math.round(musicVolume * 100)}%</small></span><input type="range" min="0" max="100" value={Math.round(musicVolume * 100)} onChange={(e) => setMusicVolume(Number(e.target.value) / 100)} style={{width:"100%"}} /></label>
            <div className="setting-row"><span><strong>Daily Rewards &amp; Game Invitations</strong><small>{pushNotificationStatus}</small></span><button className={pushNotificationsEnabled ? "online-secondary-button" : "signup-google-button"} style={{width:"auto",minHeight:38,padding:"8px 14px",flexShrink:0}} onClick={pushNotificationsEnabled ? disableGameNotifications : enableGameNotifications}>{pushNotificationsEnabled ? "Disable" : "Enable"}</button></div>
          </section>
        </div>}
        <header className="topbar">
          <button className="icon-button" onClick={() => setScreen("games")} aria-label="Back">{icons.back}</button>
          <div><h1>NO TEEN</h1><p>نو ترین</p></div>
          {renderAccountMenu()}
        </header>
        <section className="mode-hero">
          <div className="hero-board game-choice-art" aria-hidden="true">
            <span className="gold-piece" /><span className="navy-piece" /><span className="gold-piece" /><span className="navy-piece" />
          </div>
          <p className="eyebrow">NO TEEN</p>
          <h2>Choose a game mode</h2>
        </section>
        <section className="mode-list">
          {!guestMode && <button onClick={() => { if (typeof navigator !== "undefined" && !navigator.onLine) { window.alert("Play Online requires an internet connection. Computer and Two Players modes work offline."); return; } if (!googleUser) { try { window.sessionStorage.setItem("no-teen-pending-online", "no-teen"); } catch {} setScreen("auth"); return; } setNoTeenMode("online"); setScreen("no-teen-game"); }}>
            <span className="mode-icon">↗</span>
            <span><strong>Play Online</strong><small>Find online players and invite friends</small></span>
            <span className="chevron">›</span>
          </button>}
          <button onClick={() => { setNoTeenMode("cpu"); setScreen("no-teen-game"); }}>
            <span className="mode-icon">AI</span>
            <span><strong>Play with Computer</strong><small>Play against the computer</small></span>
            <span className="chevron">›</span>
          </button>
          <button onClick={() => { setNoTeenMode("local"); setScreen("no-teen-game"); }}>
            <span className="mode-icon">2P</span>
            <span><strong>Two Players</strong><small>Play on the same device</small></span>
            <span className="chevron">›</span>
          </button>
        </section>
      </main>
    );
  }

  if (screen === "no-teen-game") {
    return (
      <main className={`app-shell game-screen ${mode === "online" && googleUser ? "online-expanded" : ""}`}>
        {exitConfirmOpen && <div className="settings-backdrop" style={{zIndex:10000}} onClick={() => { if (!exitConfirmBusy) setExitConfirmOpen(false); }}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="noTeenExitTitle" onClick={(e) => e.stopPropagation()}>
            <div className="settings-heading"><h2 id="noTeenExitTitle">Exit Game?</h2></div>
            <p style={{lineHeight:1.6,margin:"12px 0 18px"}}>Are you sure you want to exit and close the game?</p>
            {exitConfirmError && <p role="alert" style={{color:"#ffb4a9",fontSize:13}}>{exitConfirmError}</p>}
            <div style={{display:"flex",gap:10}}>
              <button className="signup-guest-button" style={{flex:1}} onClick={() => { setExitConfirmOpen(false); setExitConfirmError(""); }} disabled={exitConfirmBusy}>No</button>
              <button className="signup-google-button" style={{flex:1,minHeight:48}} onClick={confirmNoTeenExit} disabled={exitConfirmBusy}>{exitConfirmBusy ? "Closing…" : "Yes"}</button>
            </div>
          </section>
        </div>}
        {settingsOpen && <div className="settings-backdrop" onClick={() => setSettingsOpen(false)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-label="Sound settings" onClick={(e) => e.stopPropagation()}>
            <div className="settings-heading"><h2>⚙ Settings</h2><button className="settings-close" onClick={() => setSettingsOpen(false)}>×</button></div>
            <label className="setting-row"><span><strong>Background Music</strong><small>Soft continuous game melody</small></span><input type="checkbox" checked={musicOn} onChange={(e) => setMusicOn(e.target.checked)} /></label>
            <label className="setting-row"><span><strong>Sound Effects</strong><small>Moves, captures and game events</small></span><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /></label>
            <label className="setting-row"><span><strong>Touch Sounds</strong><small>Button taps and typing-style clicks</small></span><input type="checkbox" checked={touchOn} onChange={(e) => setTouchOn(e.target.checked)} /></label>
            <label className="setting-track"><span><strong>Background Melody</strong><small>Choose the tune for the whole app</small></span><select value={musicStyle} onChange={(e) => setMusicStyle(e.target.value)}><option value="piano">1. Original Piano Melody</option><option value="custom">2. Custom Piano Melody</option></select></label>
             <label className="setting-track"><span><strong>Music Volume</strong><small>{Math.round(musicVolume * 100)}%</small></span><input type="range" min="0" max="100" value={Math.round(musicVolume * 100)} onChange={(e) => setMusicVolume(Number(e.target.value) / 100)} style={{width:"100%"}} /></label>
            <div className="setting-row"><span><strong>Daily Rewards &amp; Game Invitations</strong><small>{pushNotificationStatus}</small></span><button className={pushNotificationsEnabled ? "online-secondary-button" : "signup-google-button"} style={{width:"auto",minHeight:38,padding:"8px 14px",flexShrink:0}} onClick={pushNotificationsEnabled ? disableGameNotifications : enableGameNotifications}>{pushNotificationsEnabled ? "Disable" : "Enable"}</button></div>
          </section>
        </div>}
        <header className="topbar game-topbar">
          <button className="icon-button" onClick={() => { setExitConfirmError(""); setExitConfirmOpen(true); }} aria-label="Back">{icons.back}</button>
          <div className="game-title"><h1>NO TEEN</h1><p>نو ترین</p></div>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <button className="icon-button" onClick={() => { setExitConfirmError(""); setExitConfirmOpen(true); }} aria-label="Home">⌂</button>
          </div>
          {renderAccountMenu()}
        </header>
        {sharedAuthReady ? (
          <iframe key={`${noTeenMode}-${iframeBuildId}`} title="NO TEEN classic game" src={`/no-teen.html?mode=${noTeenMode}&build=${iframeBuildId}${guestMode ? "&guest=1" : ""}${shareInviteCode && shareInviteGame === "no-teen" ? `&invite=${encodeURIComponent(shareInviteCode)}` : ""}${noTeenTournamentMatchId ? `&tournamentMatch=${encodeURIComponent(noTeenTournamentMatchId)}` : ""}${pushInviteGame === "no-teen" && pushInviteId ? `&pushInvite=${encodeURIComponent(pushInviteId)}&pushAction=${encodeURIComponent(pushInviteAction || "open")}` : ""}`} style={{width:"100%",height:"calc(100dvh - 88px)",border:0,borderRadius:16,background:"#101a19"}} />
        ) : (
          <div style={{padding:20,color:"#f4ead5",textAlign:"center"}}>Checking shared sign-in…</div>
        )}
        {noTeenPremiumRoom?.premium_board_id && noTeenPremiumRoom.status === "playing" && googleUser && supabaseRef.current && (
          <div style={{position:"fixed",right:12,bottom:"max(12px, env(safe-area-inset-bottom))",zIndex:1800}}>
            <PremiumMatchTools client={supabaseRef.current} room={noTeenPremiumRoom} user={googleUser} />
          </div>
        )}
      </main>
    );
  }

  if (screen === "rules") {
    return (
      <main className="app-shell rules-screen">
        <header className="topbar">
          <button className="icon-button" onClick={() => setScreen("modes")} aria-label="Back">{icons.back}</button>
          <div><h1>Rules & Help</h1><p>قواعد اور رہنمائی</p></div>
          <button className="language-button" onClick={() => setLanguage((v) => v === "en" ? "ur" : "en")}>            {language === "en" ? "اردو" : "English"}
          </button>
        <button className="update-button" onClick={handleAppUpdate} disabled={appUpdating} aria-label="Check for app updates">{appUpdating ? "Updating…" : "↻ Update"}</button>
        </header>
        {language === "en" ? (
          <article className="rules-card">
            <h2>How to play</h2>
            <ol>
              <li><strong>Move:</strong> Select a piece, then choose a highlighted adjacent point connected by a line.</li>
              <li><strong>Capture:</strong> Jump over an adjacent opponent piece onto the empty point immediately beyond it.</li>
              <li><strong>Multi-jump:</strong> If another jump is possible, you may choose to continue or press Finish Turn after any capture.</li>
              <li><strong>Win:</strong> Capture every opponent piece or leave the opponent without any legal move.</li>
            </ol>
          </article>
        ) : (
          <article className="rules-card urdu">
            <h2>کیسے کھیلیں</h2>
            <ol>
              <li><strong>حرکت:</strong> اپنی گولی چُنیں، پھر لکیر سے جڑی روشن اگلی جگہ پر جائیں۔</li>
              <li><strong>کپچر:</strong> مخالف گولی کے اوپر سے اس کے فوراً بعد خالی جگہ پر جائیں۔</li>
              <li><strong>متواتر کُود:</strong> اگر مزید کُود ممکن ہو تو آپ چاہیں تو جاری رکھیں، یا کسی بھی کٹائی کے بعد باری ختم کریں۔</li>
              <li><strong>جیت:</strong> مخالف کی تمام گولیاں ہٹا دیں یا اسے کوئی قانونی حرکت نہ دینے دیں۔</li>
            </ol>
          </article>
        )}
      </main>
    );
  }

  return (
    <main className={`app-shell game-screen ${mode === "online" && googleUser ? "online-expanded" : ""} ${mode === "online" && ["playing", "finished"].includes(onlineRoom?.status) ? "online-match-active" : ""} ${premiumPanelOpen ? "premium-panel-active" : ""}`}>
      {exitConfirmOpen && <div className="settings-backdrop" style={{zIndex:10000}} onClick={() => { if (!exitConfirmBusy) setExitConfirmOpen(false); }}>
        <section className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="littleChessExitTitle" onClick={(e) => e.stopPropagation()}>
          <div className="settings-heading"><h2 id="littleChessExitTitle">Exit Game?</h2></div>
          <p style={{lineHeight:1.6,margin:"12px 0 18px"}}>Are you sure you want to exit and close the game?</p>
          {exitConfirmError && <p role="alert" style={{color:"#ffb4a9",fontSize:13}}>{exitConfirmError}</p>}
          <div style={{display:"flex",gap:10}}>
            <button className="signup-guest-button" style={{flex:1}} onClick={() => { setExitConfirmOpen(false); setExitConfirmError(""); }} disabled={exitConfirmBusy}>No</button>
            <button className="signup-google-button" style={{flex:1,minHeight:48}} onClick={confirmLittleChessExit} disabled={exitConfirmBusy}>{exitConfirmBusy ? "Closing…" : "Yes"}</button>
          </div>
        </section>
      </div>}
      {settingsOpen && <div className="settings-backdrop" onClick={() => setSettingsOpen(false)}>
        <section className="settings-panel" role="dialog" aria-modal="true" aria-label="Sound settings" onClick={(e) => e.stopPropagation()}>
          <div className="settings-heading"><h2>⚙ Settings</h2><button className="settings-close" onClick={() => setSettingsOpen(false)}>×</button></div>
          <label className="setting-row"><span><strong>Background Music</strong><small>Soft continuous game melody</small></span><input type="checkbox" checked={musicOn} onChange={(e) => setMusicOn(e.target.checked)} /></label>
          <label className="setting-row"><span><strong>Sound Effects</strong><small>Moves, captures and game events</small></span><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /></label>
          <label className="setting-row"><span><strong>Touch Sounds</strong><small>Button taps and typing-style clicks</small></span><input type="checkbox" checked={touchOn} onChange={(e) => setTouchOn(e.target.checked)} /></label>
          <label className="setting-track"><span><strong>Background Melody</strong><small>Choose the tune for the whole app</small></span><select value={musicStyle} onChange={(e) => setMusicStyle(e.target.value)}><option value="piano">1. Original Piano Melody</option><option value="custom">2. Custom Piano Melody</option></select></label>
             <label className="setting-track"><span><strong>Music Volume</strong><small>{Math.round(musicVolume * 100)}%</small></span><input type="range" min="0" max="100" value={Math.round(musicVolume * 100)} onChange={(e) => setMusicVolume(Number(e.target.value) / 100)} style={{width:"100%"}} /></label>
            <div className="setting-row"><span><strong>Daily Rewards &amp; Game Invitations</strong><small>{pushNotificationStatus}</small></span><button className={pushNotificationsEnabled ? "online-secondary-button" : "signup-google-button"} style={{width:"auto",minHeight:38,padding:"8px 14px",flexShrink:0}} onClick={pushNotificationsEnabled ? disableGameNotifications : enableGameNotifications}>{pushNotificationsEnabled ? "Disable" : "Enable"}</button></div>
        </section>
      </div>}
      {(mode !== "online" || ["playing", "finished"].includes(onlineRoom?.status)) && (state.variant !== "fun" ? (
        <section className="king-control-bar" aria-label="King power controls">
          <button className="icon-button" onClick={() => { setExitConfirmError(""); setExitConfirmOpen(true); }} aria-label="Exit game">{icons.back}</button>
          <div className="king-control-status">
            <strong>👑 KING POWER</strong>
            <span>🔥 {state.killStreak?.[state.turn] || 0} consecutive kills · 👑 {state.kingKillPower?.[state.turn] || 0} power available</span>
          </div>
          <button className={kingKillArmed ? "power-move-button armed king-control-button" : "power-move-button king-control-button"} onClick={() => setKingKillArmed((v) => !v)} disabled={!state.kingKillPower?.[state.turn] || winner || thinking || (mode === "ai" && state.turn === 2) || (mode === "online" && !canPlayOnline)}>{kingKillArmed ? "TAP OPPONENT KING 👑" : "👑 KING KILL"}</button>
        </section>
      ) : (
        <section className="fun-control-bar">
          <button className="icon-button" onClick={() => { setExitConfirmError(""); setExitConfirmOpen(true); }} aria-label="Exit game">{icons.back}</button>
          <strong>Little Chess · Fun Mode</strong>
          <button className={powerMoveArmed ? "power-move-button armed" : "power-move-button"} onClick={() => setPowerMoveArmed((armed) => !armed)} disabled={!powerMoves[state.turn] || winner || thinking || (mode === "ai" && state.turn === 2) || (mode === "online" && !canPlayOnline)}>{powerMoveArmed ? "Choose point" : "⚡ Power Move"}</button>
        </section>
      ))}
      {(mode !== "online" || ["playing", "finished"].includes(onlineRoom?.status)) && state.variant === "fun" && <section className="fun-mode-panel">
        <div><strong>✨ Surprise Challenge</strong><span>{funChallenge ? (funChallenge.player === state.turn ? funChallenge.text + " (" + funChallenge.remaining + " turns left)" : "Opponent challenge: " + funChallenge.remaining + " turns left") : "Challenge complete!"}</span></div>
        <div className="fun-score-row"><span>Player 1 bonus: {funBonuses[1]} · Combo: {funCombos[1]}</span><span>Player 2 bonus: {funBonuses[2]} · Combo: {funCombos[2]}</span></div>
        <button className={powerMoveArmed ? "power-move-button armed" : "power-move-button"} onClick={() => setPowerMoveArmed((armed) => !armed)} disabled={!powerMoves[state.turn] || winner || thinking || (mode === "ai" && state.turn === 2) || (mode === "online" && !canPlayOnline)}>{powerMoveArmed ? "Choose any empty point…" : powerMoves[state.turn] ? "⚡ Use Power Move" : "Power Move Used"}</button>
      </section>}
      {captureNotice && <div className="capture-notice" role="status" aria-live="assertive" style={{ position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 }}>{captureNotice}</div>}
      {kingKillAnnouncement && <div role="alert" aria-live="assertive" style={{ position: "fixed", zIndex: 10000, top: "14%", left: "50%", transform: "translateX(-50%)", width: "min(92vw, 440px)", padding: "14px 18px", borderRadius: 16, background: "linear-gradient(135deg, #102b4e, #0752a4)", color: "#fff", border: "2px solid #e8cf91", boxShadow: "0 12px 34px rgba(0,0,0,.4)", textAlign: "center", fontWeight: 800, pointerEvents: "none" }}>{kingKillAnnouncement}</div>}
      {mode === "online" && googleUser ? (
        <div className={`online-game-layout ${["playing", "finished"].includes(onlineRoom?.status) ? "online-match-active" : ""}`}>
          {["playing", "finished"].includes(onlineRoom?.status) && <>
          <section className="online-board-column">
            <div className={`player-info-bar player-info-top ${state.turn === 1 ? "active" : ""}`}>
              {renderMatchPlayerIdentity(onlineRoom?.host_id, onlineRoom?.host_id === onlineUserRef.current?.id ? getOnlineDisplayName(googleUser) : onlineUsers.find((player) => player.user_id === onlineRoom?.host_id)?.username || "Opponent", "gold")}
              <span className="player-info-piece-count">{state.counts[1]} pieces remaining</span>
              <small className="player-info-piece-count" style={{color:"#e7cb91"}}>🪙 {onlineCoinBalances?.host_coins ?? "—"}</small>
              {Number(onlineRoom?.coin_stake)>0 && <small className="player-info-piece-count" style={{color:"#e7cb91"}}>🎯 {onlineRoom.coin_stake} each</small>}
              <small>{state.turn === 1 ? "YOUR TURN" : "PLAYER"}</small>
            </div>
            <Board
          state={pendingCapture ? { ...state, board: pendingCapture.board } : state}
          selected={selected}
          destinations={destinations}
          capturingPiece={capturingPiece}
          captureFlash={captureFlash}
          lastMove={lastMove}
          kingDeathEffect={kingDeathEffect}
          captureCelebration={captureCelebration}
          onPoint={handlePoint}
          onSwipe={handleSwipe}
        />
            <div className={`player-info-bar player-info-bottom ${state.turn === 2 ? "active" : ""}`}>
              {renderMatchPlayerIdentity(onlineRoom?.guest_id, onlineRoom?.guest_id === onlineUserRef.current?.id ? getOnlineDisplayName(googleUser) : onlineUsers.find((player) => player.user_id === onlineRoom?.guest_id)?.username || (onlineRoom?.guest_id ? "Opponent" : "Waiting for player…"), "navy")}
              <span className="player-info-piece-count">{state.counts[2]} pieces remaining</span>
              <small className="player-info-piece-count" style={{color:"#e7cb91"}}>🪙 {onlineCoinBalances?.guest_coins ?? "—"}</small>
              {Number(onlineRoom?.coin_stake)>0 && <small className="player-info-piece-count" style={{color:"#e7cb91"}}>🎯 {onlineRoom.coin_stake} each</small>}
              <small>{state.turn === 2 ? "YOUR TURN" : "PLAYER"}</small>
            </div>
            {onlineRoom?.premium_board_id && <PremiumMatchTools client={supabaseRef.current} room={onlineRoom} user={onlineUserRef.current} />}
            {onlineRoom?.status === "playing" && (() => {
              const myPlayer = onlineRoom.host_id === onlineUserRef.current?.id ? 1 : 2;
              const opponentThinking = state.turn !== myPlayer;
              return <div className="online-reaction-tools">
                <div className="online-turn-timer" aria-label="Turn timer"><span style={{width: Math.min(100, turnElapsed / 30 * 100) + "%"}} /></div>
                <div className="online-reaction-row">
                  {[{message:"جلدی چلو!",emoji:"😅",label:"جلدی"},{message:"سو گئے؟",emoji:"😴",label:"سو گئے؟"},{message:"واہ!",emoji:"👏",label:"واہ"},{message:"خطرناک!",emoji:"🔥",label:"خطرناک"},{message:"کیا دیکھ رہے ہو؟",emoji:"🧐",label:"🧐"},{message:"سوچ رہے ہو؟",emoji:"🤔",label:"🤔"},{message:"سلام!",emoji:"🫡",label:"🫡"},{message:"گرمی ہو گئی!",emoji:"🥵",label:"🥵"}].map((sticker) => <button key={sticker.emoji} className="online-reaction-button" onClick={() => sendLittleChessReaction(sticker.message,sticker.emoji)} disabled={!reactionReady} title={sticker.message}>{sticker.emoji}</button>)}
                  <button className="online-reaction-button buzz-reaction-button" onClick={() => sendLittleChessReaction("BUZZ!", "😎🔔", "buzz")} disabled={!reactionReady} title="Send Buzz">😎🔔 Buzz</button>
                  <button className="online-reaction-button" onClick={offerLittleChessDraw} disabled={onlineBusy}>🤝 Offer Draw</button>
                  {opponentThinking && turnElapsed >= 10 && <button className="online-nudge-button" onClick={() => sendLittleChessReaction("جلدی چلو! ⏳","⏳")} disabled={!reactionReady}>جلدی چلو</button>}
                </div>
              </div>;
            })()}
            {onlineReaction && createPortal(
              <div className="online-floating-reaction" key={onlineReaction.id} role="status" aria-live="polite">
                <span>{onlineReaction.emoji || "💬"}</span>
                <strong>{onlineReaction.message}</strong>
                <small>{onlineReaction.sender || "Player"}</small>
              </div>,
              document.body
            )}
          </section>
          </>}
          {!["playing", "finished"].includes(onlineRoom?.status) && <aside className="online-side-panel">
                  {mode === "online" && googleUser && !["playing", "finished"].includes(onlineRoom?.status) && (
        <section className="online-room-panel online-lobby-panel">
          {!premiumPanelOpen && <><div className="online-panel-heading">Play Online</div>
          <div className="online-account-line">Signed in: {googleUser.email || googleUser.user_metadata?.full_name || "Google account"}</div></>}
          {premiumPanelOpen ? (
            <div className="premium-page-view">
              <button className="online-secondary-button" type="button" onClick={() => setPremiumPanelOpen(false)}>← Back to Online</button>
              <PremiumBoardPanel client={supabaseRef.current} user={googleUser} room={onlineRoom} busy={onlineBusy} onCreatePremiumRoom={createPremiumOnlineRoom} onCreateNormalRoom={createOnlineRoom} />
            </div>
          ) : (
            <button className="online-secondary-button premium-open-button" type="button" onClick={() => setPremiumPanelOpen(true)}>♛ Premium Board · Rs. 10</button>
          )}
          {!premiumPanelOpen && <>
          <div className="online-panel-heading">Online players — invite a player</div>
          <label style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,margin:"8px 0 12px",padding:10,borderRadius:10,background:"rgba(255,255,255,.05)",fontSize:12}}>
            <span><strong>Virtual challenge stake</strong><small style={{display:"block",opacity:.7}}>Earned Coins only · each player stakes the same amount; a draw refunds both.</small></span>
            <select value={coinStakeAmount} onChange={(e)=>setCoinStakeAmount(Number(e.target.value))} style={{maxWidth:112,padding:7,borderRadius:8,background:"#172b42",color:"#f7f0df"}}>
              <option value={0}>Off</option><option value={10}>10 coins</option><option value={25}>25 coins</option><option value={50}>50 coins</option><option value={100}>100 coins</option>
            </select>
          </label>
          {<div className="online-users-panel">
            <strong>Online players</strong>
            {onlineUsers.filter((player) => player.user_id !== googleUser.id).length === 0 ? <p>No other Little Chess players are online right now.</p> : onlineUsers.filter((player) => player.user_id !== googleUser.id).map((player) => <div className="online-user-row" key={player.user_id}><span>● {player.username}</span><button className="online-secondary-button" onClick={() => sendLittleChessInvite(player)} disabled={onlineBusy || onlineRoom?.status === "playing"}>Invite</button></div>)}
          </div>}
          {onlineInvites.length > 0 && <div className="online-invites-panel"><strong>Game invitations</strong>{onlineInvites.map((invite) => <div className="online-invite-row" key={invite.id}><span>{invite.sender_name || "A player"} invited you to Little Chess · Room {invite.room_code}{Number(invite.coin_stake) > 0 ? ` · ${invite.coin_stake} coins each (winner takes the virtual pot; draw refunds)` : ""}</span><div><button className="online-primary-button" onClick={() => respondToLittleChessInvite(invite, true)} disabled={onlineBusy}>Accept</button><button className="online-secondary-button" onClick={() => respondToLittleChessInvite(invite, false)} disabled={onlineBusy}>Decline</button></div></div>)}</div>}
          {!onlineRoom ? (
            <div className="online-room-actions">
              <div className="online-status-message">{onlineStatus || "آپ مخالف تلاش کر سکتے ہیں یا روم کوڈ سے شامل ہو سکتے ہیں۔"}</div>
              <button className="online-primary-button" onClick={createOnlineRoom} disabled={onlineBusy}>Find Opponent · Create Shared Room</button>
              <input className="online-room-code-input" aria-label="Room code" value={roomCodeInput} onChange={(event) => setRoomCodeInput(event.target.value.toUpperCase().slice(0, 6))} placeholder="Enter 6-character room code" maxLength={6} />
              <button className="online-secondary-button" onClick={joinOnlineRoom} disabled={onlineBusy}>Join Room</button>
            </div>
          ) : (
            <div className="online-room-info">
              <div>Room code: <strong>{onlineRoom.room_code}</strong></div>
              <div>{onlineStatus}</div>
              {onlineRoom.status === "waiting" && <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="online-primary-button" onClick={shareLittleChessInvitation}>Invite Player · WhatsApp / Facebook</button><button className="online-secondary-button" onClick={copyLittleChessInvitation}>Copy Invite Link + Code</button></div>}
            </div>
          )}
          {onlineRoom?.status === "playing" && <div className="online-status-message">{canPlayOnline ? "Your move" : "Waiting for opponent…"}</div>}
          {onlineStatus && <div role="status" className="online-status-message">{onlineStatus}</div>}
          </>}
        </section>
      )}

            {pendingCapture?.canContinue && (
            <div className="capture-finish-row">
              <button className="secondary" onClick={finishPendingCapture}>Finish Turn</button>
            </div>
          )}
          {["playing", "finished"].includes(onlineRoom?.status) && <div className="game-actions">
            <button onClick={undo} disabled={mode === "online" || !history.length}><span>{icons.undo}</span><small>Undo</small></button>
            <button onClick={() => restart()} disabled={mode === "online"}><span>{icons.restart}</span><small>Restart</small></button>
            <button onClick={() => setScreen("rules")}><span>{icons.rules}</span><small>Rules</small></button>
          </div>}
          </aside>}
        </div>
      ) : mode !== "online" ? (
        <>
          <div className={`player-info-bar player-info-top ${(mode === "ai" ? state.turn === 2 : state.turn === 1) ? "active" : ""}`}>
            <div className={`mini-piece ${mode === "ai" ? "navy" : "gold"}`} /><div className="player-info-copy"><strong>{mode === "ai" ? "Computer" : "Player 1"}</strong><span>{state.counts[mode === "ai" ? 2 : 1]} pieces remaining</span></div><small>{(mode === "ai" ? state.turn === 2 : state.turn === 1) ? (mode === "ai" ? "OPPONENT'S TURN" : "YOUR TURN") : "OPPONENT"}</small>
          </div>
          <Board
          state={pendingCapture ? { ...state, board: pendingCapture.board } : state}
          selected={selected}
          destinations={destinations}
          capturingPiece={capturingPiece}
          captureFlash={captureFlash}
          lastMove={lastMove}
          kingDeathEffect={kingDeathEffect}
          captureCelebration={captureCelebration}
          onPoint={handlePoint}
          onSwipe={handleSwipe}
        />
          <div className={`player-info-bar player-info-bottom ${(mode === "ai" ? state.turn === 1 : state.turn === 2) ? "active" : ""}`}>
            <div className={`mini-piece ${mode === "ai" ? "gold" : "navy"}`} /><div className="player-info-copy"><strong>{mode === "ai" ? "You" : "Player 2"}</strong><span>{state.counts[mode === "ai" ? 1 : 2]} pieces remaining</span></div><small>{(mode === "ai" ? state.turn === 1 : state.turn === 2) ? "YOUR TURN" : (mode === "ai" ? "YOU" : "PLAYER")}</small>
          </div>
          {pendingCapture?.canContinue && (
            <div className="capture-finish-row">
              <button className="secondary" onClick={finishPendingCapture}>Finish Turn</button>
            </div>
          )}
          <div className="game-actions">
            <button onClick={undo} disabled={mode === "online" || !history.length}><span>{icons.undo}</span><small>Undo</small></button>
            <button onClick={() => restart()} disabled={mode === "online"}><span>{icons.restart}</span><small>Restart</small></button>
            <button onClick={() => setScreen("rules")}><span>{icons.rules}</span><small>Rules</small></button>
          </div>
        </>
      ) : null}


      {visibleWinner && (
        <div className="winner-overlay">
          <div className="winner-card">
            <div className="winner-crown">♛</div>
            <p>{visibleWinner === 1 ? "Golden Player Wins!" : mode === "ai" ? "Computer Wins!" : "Navy Player Wins!"}</p>
            <h2>{visibleWinner === 1 ? "Player 1" : mode === "ai" ? "Computer" : "Player 2"} won</h2>
            <button onClick={() => mode === "online" ? startGame("online") : restart()}>{mode === "online" ? "New Online Game" : "Play Again"}</button>
            <button className="secondary" onClick={() => setScreen("modes")}>Game Modes</button>
          </div>
        </div>
      )}
    </main>
  );
}

function Board({ state, selected, destinations, capturingPiece, captureFlash, lastMove, kingDeathEffect, captureCelebration, onPoint, onSwipe }) {
  const dragFrom = useRef(null);
  const boardRef = useRef(null);
  const skipClick = useRef(false);
  const [draggingPiece, setDraggingPiece] = useState(null);
  const boardPadding = 8;
  const width = 100;
  const height = 100;
  const layoutCols = state.cols || COLS;
  const layoutRows = state.rows || ROWS;
  const activePoints = state.activePoints || Array.from({ length: state.board.length }, (_, index) => index);
  const activePointSet = new Set(activePoints);
  const [movingPiece, setMovingPiece] = useState(null);
  const [moveTrail, setMoveTrail] = useState([]);
  const animationTimers = useRef([]);

  const xy = (point) => {
    const configured = state.pointPositions?.[point];
    if (configured && Number.isFinite(configured.x) && Number.isFinite(configured.y)) return configured;
    const row = Math.floor(point / layoutCols);
    const col = point % layoutCols;
    return {
      x: boardPadding + col * ((width - boardPadding * 2) / (layoutCols - 1)),
      y: boardPadding + row * ((height - boardPadding * 2) / (layoutRows - 1))
    };
  };

  useEffect(() => {
    animationTimers.current.forEach((timer) => clearTimeout(timer));
    animationTimers.current = [];
    if (!lastMove) {
      setMovingPiece(null);
      setMoveTrail([]);
      return;
    }
    const route = [lastMove.from, ...(lastMove.path || [lastMove.to])];
    const points = route.map((point) => xy(point));
    setMoveTrail(points);
    setMovingPiece({ player: lastMove.player, isKing: state.kingPoints?.[lastMove.player] === lastMove.to, x: points[0].x, y: points[0].y });

    points.slice(1).forEach((point, index) => {
      const timer = window.setTimeout(() => {
        setMovingPiece({ player: lastMove.player, isKing: state.kingPoints?.[lastMove.player] === lastMove.to, x: point.x, y: point.y });
        if (index === points.length - 2) {
          const finishTimer = window.setTimeout(() => {
            setMovingPiece(null);
            setMoveTrail([]);
          }, 520);
          animationTimers.current.push(finishTimer);
        }
      }, (index + 1) * 820);
      animationTimers.current.push(timer);
    });
    return () => animationTimers.current.forEach((timer) => clearTimeout(timer));
  }, [lastMove?.animationId]);

  const pointAt = (clientX, clientY) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = ((clientX - rect.left) / rect.width) * 100;
    const y = ((clientY - rect.top) / rect.height) * 100;
    let nearest = null, best = Infinity;
    for (const point of activePoints) {
      const p = xy(point);
      const distance = Math.hypot(x - p.x, y - p.y);
      if (distance < best) { best = distance; nearest = point; }
    }
    return best <= 12 ? nearest : null;
  };

  const pieceStyle = (player) => player === 1 ? {
    background: "radial-gradient(circle at 34% 25%, #ffffff 0 8%, #f5ecd9 30%, #ded0b6 62%, #aa9676 100%)",
    border: "1px solid #fffaf0"
  } : {
    background: "radial-gradient(circle at 34% 25%, #b8e2ff 0 8%, #1688e8 36%, #0752a4 72%, #052e66 100%)",
    border: "1px solid #b7ddff"
  };

  return (
    <div className="board-wrap">
      <div className="wood-board" ref={boardRef} style={{ aspectRatio: `${layoutCols - 1} / ${layoutRows - 1}` }}>
        <svg className="board-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {Array.isArray(state.connections)
            ? state.connections.map(([from, to], index) => {
                const start = xy(from), end = xy(to);
                return <line key={`edge-${index}`} x1={start.x} y1={start.y} x2={end.x} y2={end.y} />;
              })
            : Array.from({ length: layoutRows }, (_, row) =>
            Array.from({ length: layoutCols }, (_, col) => {
              const from = row * COLS + col;
              const start = xy(from);
              return [
                activePointSet.has(from) && col < layoutCols - 1 && activePointSet.has(from + 1) ? <line key={`h-${from}`} x1={start.x} y1={start.y} x2={xy(from + 1).x} y2={xy(from + 1).y} /> : null,
                activePointSet.has(from) && row < layoutRows - 1 && activePointSet.has(from + layoutCols) ? <line key={`v-${from}`} x1={start.x} y1={start.y} x2={xy(from + layoutCols).x} y2={xy(from + layoutCols).y} /> : null,
                activePointSet.has(from) && row < layoutRows - 1 && col < layoutCols - 1 && activePointSet.has(from + layoutCols + 1) ? <line key={`d1-${from}`} x1={start.x} y1={start.y} x2={xy(from + layoutCols + 1).x} y2={xy(from + layoutCols + 1).y} /> : null,
                activePointSet.has(from) && row < layoutRows - 1 && col > 0 && activePointSet.has(from + layoutCols - 1) ? <line key={`d2-${from}`} x1={start.x} y1={start.y} x2={xy(from + layoutCols - 1).x} y2={xy(from + layoutCols - 1).y} /> : null
              ];
            })
          )}
        </svg>
        {kingDeathEffect && (() => {
          const targetPos = xy(kingDeathEffect.target);
          const fromPos = kingDeathEffect.attackerFrom != null ? xy(kingDeathEffect.attackerFrom) : null;
          const toPos = kingDeathEffect.attackerTo != null ? xy(kingDeathEffect.attackerTo) : null;
          return <div key={kingDeathEffect.id} className={`king-death-overlay ${kingDeathEffect.kind === "power" ? "power" : "strike"}`} aria-hidden="true">
            {fromPos && toPos && <svg className="king-death-projectile" viewBox="0 0 100 100" preserveAspectRatio="none"><line x1={fromPos.x} y1={fromPos.y} x2={toPos.x} y2={toPos.y} /><path d={`M ${toPos.x - 2.5} ${toPos.y - 1.2} L ${toPos.x + 2.5} ${toPos.y} L ${toPos.x - 2.5} ${toPos.y + 1.2} Z`} /></svg>}
            <span className="king-death-energy-net" />
            <span className="king-death-target" style={{ left: `${targetPos.x}%`, top: `${targetPos.y}%` }} />
            <span className="king-death-caption">👑 KING DESTROYED</span>
          </div>;
        })()}
        {captureCelebration && <div key={captureCelebration.id} className="kill-callout" aria-live="assertive">{captureCelebration.label}</div>}
        {state.board.map((piece, point) => {
          if (!activePointSet.has(point)) return null;
          const pos = xy(point);
          const canMove = destinations.includes(point);
          const isAnimatedDestination = movingPiece?.to === point;
          return (
            <button
              key={point}
              className={[
                "board-point",
                piece ? `has-piece player-${piece}` : "",
                selected === point ? "selected" : "",
                capturingPiece === point ? "capturing" : "",
                canMove ? "valid-move" : ""
              ].join(" ")}
              style={{ left: `${pos.x}%`, top: `${pos.y}%`, touchAction: "none" }}
              onClick={() => { if (skipClick.current) { skipClick.current = false; return; } if (dragFrom.current == null) onPoint(point); }}
              onPointerDown={(event) => {
                if (piece === state.turn && event.isPrimary) {
                  event.preventDefault();
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  dragFrom.current = point;
                  setDraggingPiece({ from: point, player: piece, x: pos.x, y: pos.y });
                }
              }}
              onPointerMove={(event) => {
                if (dragFrom.current == null) return;
                const rect = boardRef.current?.getBoundingClientRect();
                if (!rect) return;
                setDraggingPiece((current) => current ? { ...current, x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 } : current);
              }}
              onPointerUp={(event) => {
                const from = dragFrom.current;
                if (from == null) return;
                const target = pointAt(event.clientX, event.clientY);
                dragFrom.current = null;
                setDraggingPiece(null);
                skipClick.current = true;
                if (target == null || target === from) onPoint(from);
                else onSwipe(from, target);
              }}
              onPointerCancel={() => { dragFrom.current = null; setDraggingPiece(null); }}
              aria-label={`Point ${point + 1}${piece ? `, player ${piece} ${state.kingPoints?.[piece] === point ? "King" : "piece"}` : ", empty"}${canMove ? ", valid move" : ""}`}            >
              {piece && !isAnimatedDestination && draggingPiece?.from !== point && (
                state.kingPoints?.[piece] === point
                  ? <span className={`king-piece player-${piece}`} aria-label="King"><svg viewBox="0 0 48 44" aria-hidden="true"><path d="M5 34 2 12l11 8 11-17 11 17 11-8-3 22H5Zm1 4h36v4H6z" fill="currentColor" stroke="rgba(255,255,255,.72)" strokeWidth="1.2" strokeLinejoin="round"/><circle cx="2.5" cy="10" r="2.5" fill="currentColor"/><circle cx="24" cy="3" r="2.5" fill="currentColor"/><circle cx="45.5" cy="10" r="2.5" fill="currentColor"/></svg></span>
                  : <span className="piece"><i /></span>
              )}
              {piece === 0 && canMove && <span className="move-dot" />}
            </button>
          );
        })}
        {moveTrail.length > 1 && (
          <svg className="move-trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={moveTrail.map((point) => `${point.x},${point.y}`).join(" ")} />
            {moveTrail.slice(1).map((point, index) => (
              <circle key={`trail-${index}`} cx={point.x} cy={point.y} r="1.45" />
            ))}
          </svg>
        )}
        {captureFlash.map(({ point, player, isKing }) => {
          const pos = xy(point);
          return <span key={point} className={`captured-piece player-${player} ${isKing ? "captured-king" : ""}`} style={{ left: `${pos.x}%`, top: `${pos.y}%` }} aria-label={isKing ? `Player ${player} King captured` : `Player ${player} piece captured`}>{isKing ? <svg viewBox="0 0 48 44" aria-hidden="true"><path d="M5 34 2 12l11 8 11-17 11 17 11-8-3 22H5Zm1 4h36v4H6z" fill="currentColor" stroke="rgba(255,255,255,.72)" strokeWidth="1.2" strokeLinejoin="round"/></svg> : <i />}<b>×</b><em className="capture-spark">✦</em></span>;
        })}
        {draggingPiece && (
          <span className={`moving-piece dragging-piece ${state.kingPoints?.[draggingPiece.player] === draggingPiece.from ? `king-piece player-${draggingPiece.player}` : ""}`} style={{ left: `${draggingPiece.x}%`, top: `${draggingPiece.y}%`, transition: "none", ...pieceStyle(draggingPiece.player) }} aria-hidden="true">{state.kingPoints?.[draggingPiece.player] === draggingPiece.from ? <svg viewBox="0 0 48 44"><path d="M5 34 2 12l11 8 11-17 11 17 11-8-3 22H5Zm1 4h36v4H6z" fill="currentColor"/></svg> : <i />}</span>
        )}
        {!draggingPiece && movingPiece && (
          <span
            className="moving-piece"
            style={{
              left: `${movingPiece.x}%`,
              top: `${movingPiece.y}%`,
              transition: "left 230ms ease-in-out, top 230ms ease-in-out",
              ...pieceStyle(movingPiece.player)
            }}
            aria-hidden="true"
          >{movingPiece.isKing ? <svg viewBox="0 0 48 44"><path d="M5 34 2 12l11 8 11-17 11 17 11-8-3 22H5Zm1 4h36v4H6z" fill="currentColor"/></svg> : <i />}</span>
        )}
      </div>
    </div>
  );
}

export default App;