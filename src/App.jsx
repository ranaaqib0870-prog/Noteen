import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  COLS,
  ROWS,
  createInitialState,
  getCompleteTurnOptions,
  applyCompleteTurn,
  getWinner,
  chooseAiMove,
  getCapturesForPiece
} from "./little-chess/littleChess.js";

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

function speakOut(enabled) {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance("Out! Out!");
    utterance.lang = "en-US";
    utterance.rate = 0.92;
    utterance.pitch = 1.05;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  } catch {}
}

function appSound(enabled, type) {
  if (!enabled) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = type === "capture" ? 180 : type === "win" ? 520 : 330;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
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
  const isLittleChessMode = requestedGame === "little-chess" && ["local", "ai", "online"].includes(requestedMode);
  const isNoTeenMode = requestedGame === "no-teen" && ["local", "cpu", "online"].includes(requestedMode);
  const updateReturn = (() => { try { const value = JSON.parse(window.sessionStorage.getItem("no-teen-update-return") || "null"); return value && typeof value === "object" ? value : null; } catch { return null; } })();
  const onlineReturn = initialParams.get("online") === "1" || (requestedGame === "little-chess" && requestedMode === "online") || pendingGameReturn === "little-chess-online";
  const noTeenOnlineReturn = (requestedGame === "no-teen" && requestedMode === "online") || pendingGameReturn === "no-teen-online";
  const validScreens = ["welcome", "auth", "games", "modes", "no-teen-modes", "game", "no-teen-game", "rules"];
  const initialScreen = validScreens.includes(updateReturn?.screen) ? updateReturn.screen : noTeenOnlineReturn ? "no-teen-game"
    : onlineReturn ? "game"
    : pendingNoTeenSignupReturn === "1" ? "games"
    : isNoTeenMode ? "no-teen-game"
    : isLittleChessMode ? "game"
    : requestedGame === "no-teen" ? "no-teen-modes"
    : requestedGame === "little-chess" ? "modes" : "welcome";
  const [screen, setScreen] = useState(initialScreen);
  const [mode, setMode] = useState(["local", "ai", "online"].includes(updateReturn?.mode) ? updateReturn.mode : onlineReturn ? "online" : isLittleChessMode ? requestedMode : "local");
  const [googleUser, setGoogleUser] = useState(null);
  const [guestMode, setGuestMode] = useState(() => { try { return window.sessionStorage.getItem("no-teen-guest-mode") === "1"; } catch { return false; } });
  const [onlineListOpen, setOnlineListOpen] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [noTeenMode, setNoTeenMode] = useState(["cpu", "local", "online"].includes(updateReturn?.noTeenMode) ? updateReturn.noTeenMode : noTeenOnlineReturn ? "online" : isNoTeenMode ? requestedMode : "cpu");
  const savedAudioSettings = (() => { try { return JSON.parse(localStorage.getItem("game-audio-settings") || "null"); } catch { return null; } })();
  const [sharedAuthReady, setSharedAuthReady] = useState(false);
  const [appUpdating, setAppUpdating] = useState(false);
  // A fresh iframe URL on every app load prevents legacy game HTML from staying cached.
  const [iframeBuildId] = useState(() => Date.now().toString(36));
  const handleAppUpdate = async () => {
    if (appUpdating) return;
    setAppUpdating(true);
    try {
      try { window.sessionStorage.setItem("no-teen-update-return", JSON.stringify({ screen, mode, noTeenMode })); } catch {}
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
  const [state, setState] = useState(() => createInitialState());
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(null);
  const [pendingCapture, setPendingCapture] = useState(null);
  const [destinations, setDestinations] = useState([]);
  const [sound, setSound] = useState(savedAudioSettings?.effectsOn ?? true);
  const [musicOn, setMusicOn] = useState(savedAudioSettings?.musicOn ?? true);
  const [touchOn, setTouchOn] = useState(savedAudioSettings?.touchOn ?? true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [musicStyle, setMusicStyle] = useState(savedAudioSettings?.musicStyle || "piano");
  const audioContextRef = useRef(null);
  const [language, setLanguage] = useState("en");
  const [capturingPiece, setCapturingPiece] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [captureFlash, setCaptureFlash] = useState([]);
  const [lastMove, setLastMove] = useState(null);
  const captureTimer = useRef(null);
  const aiTimer = useRef(null);
  const [onlineRoom, setOnlineRoom] = useState(null);
  const [onlineStatus, setOnlineStatus] = useState("");
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [onlineInvites, setOnlineInvites] = useState([]);
  const [unreadInviteCount, setUnreadInviteCount] = useState(0);
  const [invitationBellOpen, setInvitationBellOpen] = useState(false);
  const supabaseRef = useRef(null);
  const onlineUserRef = useRef(null);
  const roomChannelRef = useRef(null);
  const presenceChannelRef = useRef(null);
  const inviteChannelRef = useRef(null);
  const autoRoomAttemptRef = useRef("");

  const showCapturedPieces = (move, currentState) => {
    const points = move.captures || (move.captured != null ? [move.captured] : []);
    if (!points.length) return;
    const opponent = currentState.turn === 1 ? 2 : 1;
    setCaptureFlash(points.map((point) => ({ point, player: opponent })));
    speakOut(sound);
    clearTimeout(captureTimer.current);
    captureTimer.current = setTimeout(() => setCaptureFlash([]), Math.max(950, (move.path?.length || 1) * 260 + 500));
  };

  const winner = getWinner(state);
  const isAiTurn = mode === "ai" && state.turn === 2;
  const canPlayOnline = mode !== "online" || (onlineRoom?.status === "playing" && onlineRoom.current_turn === onlineUserRef.current?.id && !onlineBusy);

  const restart = (nextMode = mode) => {
    setState(createInitialState());
    setHistory([]);
    setSelected(null);
    setPendingCapture(null);
    setDestinations([]);
    setCapturingPiece(null);
    setCaptureFlash([]);
    setLastMove(null);
    clearTimeout(captureTimer.current);
    setThinking(false);
    setMode(nextMode);
  };

  useEffect(() => {
    if (!sharedAuthReady || !googleUser) return;
    let pending = null;
    try { pending = window.sessionStorage.getItem("no-teen-pending-online"); } catch {}
    if (pending) {
      try { window.sessionStorage.removeItem("no-teen-pending-online"); } catch {}
      if (pending === "little-chess") { restart("online"); setScreen("game"); setMode("online"); }
      if (pending === "no-teen") { setNoTeenMode("online"); setScreen("no-teen-game"); }
    } else if (screen === "welcome" || screen === "auth") setScreen("games");
  }, [sharedAuthReady, googleUser]);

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

  const startGame = (nextMode) => {
    if (nextMode === "online" && guestMode) return;
    if (nextMode === "online" && !googleUser) {
      try { window.sessionStorage.setItem("no-teen-pending-online", "little-chess"); } catch {}
      setScreen("auth");
      return;
    }
    if (nextMode === "online") autoRoomAttemptRef.current = "";
    restart(nextMode);
    setOnlineRoom(null);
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
      const redirectTo = "https://little-chess-no-teen.vercel.app/?online=1";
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

  const getOnlineClientWithoutAuth = async () => {
    if (!supabaseRef.current) {
      const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.120.0");
      supabaseRef.current = createClient("https://wlcdrrclioudyhjxdvce.supabase.co", "sb_publishable_Gm-RsiruDqhY8ZjHF3BESg_V9QHiASf", { auth: { storage: window.localStorage, storageKey: "sb-wlcdrrclioudyhjxdvce-auth-token", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    }
    return supabaseRef.current;
  };

  const signOutSharedAccount = async () => {
    try {
      const client = await getOnlineClientWithoutAuth();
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
      const redirectTo = "https://little-chess-no-teen.vercel.app/";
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
          redirectTo: "https://little-chess-no-teen.vercel.app/?game=no-teen&mode=online",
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

  // Initialize the shared Supabase browser session before loading NO TEEN's iframe.
  // Both games use the same project, publishable key, origin, and default auth storage.
  useEffect(() => {
    let active = true;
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
    const boardState = room.board_state;
    const incomingBoard = Array.isArray(boardState.board) ? boardState.board : null;
    const previousCount = state.board.filter(Boolean).length;
    const incomingCount = incomingBoard ? incomingBoard.filter(Boolean).length : previousCount;
    if (incomingBoard && incomingCount < previousCount) {
      const captured = state.board.map((piece, point) => piece && !incomingBoard[point] ? point : -1).filter((point) => point >= 0);
      if (captured.length) showCapturedPieces({ captures: captured }, state);
    }
    setOnlineRoom(room);
    setState({
      board: incomingBoard || createInitialState().board,
      turn: room.current_turn === room.host_id ? 1 : 2,
      counts: { 1: Number(boardState.counts?.[1] ?? 15), 2: Number(boardState.counts?.[2] ?? 15) }
    });
    setHistory([]);
    setSelected(null);
    setDestinations([]);
    setLastMove(null);
    if (room.status === "waiting") setOnlineStatus("Room created. Share this code with your friend and wait for them to join.");
    else if (room.status === "finished") setOnlineStatus(room.winner_id === onlineUserRef.current?.id ? "You won the game!" : "The game has finished.");
    else setOnlineStatus(room.current_turn === onlineUserRef.current?.id ? "Your turn." : "Opponent's turn.");  };

  const watchOnlineRoom = async (room) => {
    const client = supabaseRef.current;
    if (roomChannelRef.current) await client.removeChannel(roomChannelRef.current);
    roomChannelRef.current = client.channel("little-chess-room-" + room.id)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "game_rooms", filter: "id=eq." + room.id }, (payload) => {
        if (payload.new?.board_state?.game === "little-chess") applyOnlineRoom(payload.new);
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setOnlineStatus("Live connection issue. Please check your internet and retry.");
      });
  };

  const createOnlineRoom = async () => {
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      const { data, error } = await client.rpc("create_little_chess_room");
      if (error) throw error;
      applyOnlineRoom(data);
      await watchOnlineRoom(data);
    } catch (error) {
      setOnlineStatus(error.message || "Could not create the room. Please try again.");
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

  const sendLittleChessInvite = async (target) => {
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      let room = onlineRoom;
      if (!room || room.status !== "waiting" || room.host_id !== onlineUserRef.current?.id) {
        const { data, error } = await client.rpc("create_little_chess_room");
        if (error) throw error;
        room = data;
        applyOnlineRoom(room);
        await watchOnlineRoom(room);
      }
      const { error } = await client.from("game_invites").insert({ sender_id: onlineUserRef.current.id, recipient_id: target.user_id, room_id: room.id, room_code: room.room_code, sender_name: getOnlineDisplayName(onlineUserRef.current) });
      if (error) throw error;
      setOnlineStatus("Invitation sent to " + target.username + ".");
    } catch (error) { setOnlineStatus(error.message || "Could not send the invitation."); }
    finally { setOnlineBusy(false); }
  };

  const respondToLittleChessInvite = async (invite, accept) => {
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      if (accept) {
        const { data, error } = await client.rpc("join_little_chess_room", { p_room_code: invite.room_code });
        if (error) throw error;
        applyOnlineRoom(data);
        await watchOnlineRoom(data);
        autoRoomAttemptRef.current = onlineUserRef.current?.id || googleUser?.id || "";
        setMode("online");
        setScreen("game");
      }
      const { error } = await client.from("game_invites").update({ status: accept ? "accepted" : "declined" }).eq("id", invite.id).eq("status", "pending");
      if (error) throw error;
      setOnlineInvites((items) => items.filter((item) => item.id !== invite.id));
       setUnreadInviteCount((count) => Math.min(count, Math.max(0, onlineInvites.length - 1)));
      if (accept) setOnlineStatus("You joined " + (invite.sender_name || "the player") + "'s room.");
    } catch (error) { setOnlineStatus(error.message || "Could not respond to the invitation."); }
    finally { setOnlineBusy(false); }
  };

  const commitOnlineMove = async (move) => {
    if (!onlineRoom || !canPlayOnline || onlineBusy) return;
    setOnlineBusy(true);
    try {
      const client = await getOnlineClient();
      const next = applyCompleteTurn(state, move);
      const nextTurnUser = onlineUserRef.current.id === onlineRoom.host_id ? onlineRoom.guest_id : onlineRoom.host_id;
      const { data, error } = await client.rpc("submit_game_move", {
        p_room_id: onlineRoom.id,
        p_move: { from: move.from, to: move.to, captures: move.captures || (move.captured != null ? [move.captured] : []) },
        p_board_state: { game: "little-chess", board: next.board, counts: next.counts },
        p_next_turn: nextTurnUser
      });
      if (error) throw error;
      applyOnlineRoom(data);
      const winningPlayer = getWinner(next);
      if (winningPlayer) {
        const winnerId = winningPlayer === 1 ? onlineRoom.host_id : onlineRoom.guest_id;
        const { data: finished, error: finishError } = await client.rpc("finish_game_room", { p_room_id: onlineRoom.id, p_winner_id: winnerId });
        if (finishError) throw finishError;
        applyOnlineRoom(finished);
      }
    } catch (error) {
      setOnlineStatus(error.message || "Move could not be synchronized. Please try again.");
    } finally { setOnlineBusy(false); }
  };

  useEffect(() => () => {
    clearTimeout(aiTimer.current);
    clearTimeout(captureTimer.current);
    if (roomChannelRef.current && supabaseRef.current) supabaseRef.current.removeChannel(roomChannelRef.current);
    if (presenceChannelRef.current && supabaseRef.current) supabaseRef.current.removeChannel(presenceChannelRef.current);
    if (inviteChannelRef.current && supabaseRef.current) supabaseRef.current.removeChannel(inviteChannelRef.current);
  }, []);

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
        const { data, error } = await client.from("game_invites").select("id,sender_id,room_id,room_code,sender_name,created_at").eq("recipient_id", user.id).eq("status", "pending").order("created_at", { ascending: false }).limit(10);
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
    const userId = googleUser.id;
    if (!userId || autoRoomAttemptRef.current === userId) return;
    autoRoomAttemptRef.current = userId;
    let active = true;
    (async () => {
      try {
        const client = await getOnlineClient();
        const { data, error } = await client.rpc("create_little_chess_room");
        if (error) throw error;
        if (!active) return;
        applyOnlineRoom(data);
        await watchOnlineRoom(data);
        if (active) setOnlineStatus(data.status === "playing"
          ? "Your active online room has been reopened."
          : "Your online room was created automatically. Invite an online player or wait for an invitation.");
      } catch (error) {
        if (active) setOnlineStatus(error.message || "Automatic room creation failed. You can retry with Create Room.");
      }
    })();
    return () => { active = false; };
  }, [screen, mode, googleUser, sharedAuthReady]);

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
      localStorage.setItem("game-audio-settings", JSON.stringify({ musicOn, effectsOn: sound, touchOn, musicStyle }));
      const frame = document.querySelector('iframe[title="NO TEEN classic game"]');
      frame?.contentWindow?.postMessage({ type: "GAME_AUDIO_SETTINGS", musicOn, effectsOn: sound, touchOn, musicStyle }, window.location.origin);
    } catch {}
  }, [musicOn, sound, touchOn, musicStyle]);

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
      master.gain.value = 0.32;
      lowpass.connect(master);
      master.connect(ctx.destination);
      const progressions = {
        piano: [[130.81,164.81,196,246.94],[110,130.81,164.81,196],[87.31,110,130.81,164.81],[98,123.47,146.83,196]],
        ambient: [[110,138.59,164.81,207.65],[98,123.47,146.83,185],[82.41,110,130.81,164.81],[92.5,116.54,138.59,185]],
        classic: [[146.83,185,220,261.63],[123.47,146.83,185,220],[98,123.47,146.83,185],[110,138.59,164.81,220]]
      };
      const melody = musicStyle === "ambient"
        ? [440,392,329.63,392,493.88,440,392,329.63,349.23,392,440,523.25,493.88,440,392,349.23]
        : musicStyle === "classic"
        ? [587.33,523.25,440,493.88,659.25,587.33,493.88,440,523.25,493.88,392,440,587.33,523.25,440,392]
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
        if (musicStyle === "piano") {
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
  }, [screen, musicOn, musicStyle]);

  useEffect(() => {
    if (screen !== "game" || !isAiTurn || winner) return;
    setThinking(true);
    aiTimer.current = setTimeout(() => {
      const move = chooseAiMove(state, difficulty);
      if (!move) {
        setThinking(false);
        return;
      }
      setHistory((h) => [...h, state]);
      showCapturedPieces(move, state);
      setLastMove({ ...move, player: state.turn, animationId: Date.now() });
      const next = applyCompleteTurn(state, move);
      setState(next);
      setThinking(false);
      appSound(sound, isCaptureMove(move) ? "capture" : "move");
      if (getWinner(next)) appSound(sound, "win");
    }, difficulty === "easy" ? 1700 + Math.random() * 700 : difficulty === "medium" ? 2200 + Math.random() * 900 : 2700 + Math.random() * 1100);
  }, [state, isAiTurn, screen, difficulty, winner, sound]);

  const availableMoves = useMemo(() => {
    if (selected == null || pendingCapture) return [];
    return getCompleteTurnOptions(state, state.turn).filter((move) => move.from === selected);
  }, [state, selected, pendingCapture]);

  const captureBoardState = (board) => ({ ...state, board, turn: state.turn });
  const finishHumanTurn = (move, originalState = state) => {
    if (mode === "online") { commitOnlineMove(move); setPendingCapture(null); return; }
    setHistory((h) => [...h, originalState]);
    showCapturedPieces(move, originalState);
    setLastMove({ ...move, player: originalState.turn, animationId: Date.now() });
    const next = applyCompleteTurn(originalState, move);
    setState(next);
    setPendingCapture(null);
    setSelected(null);
    setDestinations([]);
    setCapturingPiece(null);
    appSound(sound, isCaptureMove(move) ? "capture" : "move");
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
    const continuation = getCapturesForPiece({ ...sourceState, board: nextBoard }, to);
    const move = { from: original?.from ?? from, to, captured: captures[0], captures, path, piecesCaptured: captures.length };
    if (continuation.length) {
      const nextPending = { originalState: sourceState, board: nextBoard, from: move.from, current: to, path, captures, canContinue: true };
      setPendingCapture(nextPending);
      setSelected(to);
      setCapturingPiece(to);
      // Do not reveal the number or locations of further possible captures.
      setDestinations([]);
      appSound(sound, "capture");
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
    if (winner || thinking || isAiTurn || (mode === "online" && !canPlayOnline)) return;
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
    if (winner || thinking || isAiTurn || from === to || (mode === "online" && !canPlayOnline)) return;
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

  if (screen === "welcome") {
    return (
      <main className="app-shell menu-screen signup-screen">
        <header className="topbar signup-topbar">
          <div className="brand-mark" aria-label={googleUser ? getOnlineDisplayName(googleUser) : "NO TEEN"}>{googleUser ? (getOnlineDisplayName(googleUser).trim().charAt(0).toUpperCase() || "U") : "NT"}</div>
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

  if (screen === "games") {
    return (
      <main className="app-shell menu-screen">
        {settingsOpen && <div className="settings-backdrop" onClick={() => setSettingsOpen(false)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-label="Sound settings" onClick={(e) => e.stopPropagation()}>
            <div className="settings-heading"><h2>⚙ Settings</h2><button className="settings-close" onClick={() => setSettingsOpen(false)}>×</button></div>
            <label className="setting-row"><span><strong>Background Music</strong><small>Soft continuous game melody</small></span><input type="checkbox" checked={musicOn} onChange={(e) => setMusicOn(e.target.checked)} /></label>
            <label className="setting-row"><span><strong>Sound Effects</strong><small>Moves, captures and game events</small></span><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /></label>
            <label className="setting-row"><span><strong>Touch Sounds</strong><small>Button taps and typing-style clicks</small></span><input type="checkbox" checked={touchOn} onChange={(e) => setTouchOn(e.target.checked)} /></label>
            <label className="setting-track"><span><strong>Music Style</strong><small>Choose your background melody</small></span><select value={musicStyle} onChange={(e) => setMusicStyle(e.target.value)}><option value="piano">Soft Piano</option><option value="ambient">Calm Ambient</option><option value="classic">Classic Melody</option></select></label>
          </section>
        </div>}
        <header className="topbar">
          <div className="brand-mark">NT</div>
          <div><h1>NO TEEN Games</h1><p>نو ترین گیمز</p></div>
          <div className="app-header-tools">
            <button className="icon-button settings-gear" onClick={() => setSettingsOpen(true)} aria-label="Settings">⚙</button>
            {googleUser && <>
              <div style={{position:"relative"}}>
                <button className="icon-button" onClick={() => { setInvitationBellOpen((open) => !open); setUnreadInviteCount(0); }} aria-label="Invitations" title="Invitations" style={{position:"relative",fontSize:21}}>
                  🔔
                  {unreadInviteCount > 0 && <span style={{position:"absolute",top:0,right:0,minWidth:17,height:17,padding:"0 4px",borderRadius:99,background:"#c83d42",color:"white",fontSize:10,fontWeight:800,lineHeight:"17px",textAlign:"center"}}>{unreadInviteCount > 9 ? "9+" : unreadInviteCount}</span>}
                </button>
                {invitationBellOpen && <section role="dialog" aria-label="Game invitations" style={{position:"absolute",right:0,top:"calc(100% + 10px)",zIndex:30,width:"min(88vw, 340px)",padding:14,borderRadius:14,border:"1px solid rgba(218,190,130,.45)",background:"#172b2b",boxShadow:"0 12px 32px rgba(0,0,0,.38)",color:"#f7ecd5"}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:10}}><strong>Game Invitations</strong><button className="settings-close" onClick={() => setInvitationBellOpen(false)} aria-label="Close invitations">×</button></div>
                  {onlineInvites.length === 0 ? <p style={{margin:0,fontSize:13,opacity:.8}}>No pending invitations.</p> : onlineInvites.map((invite) => <div className="online-invite-row" key={invite.id} style={{display:"grid",gap:8,padding:"9px 0",borderTop:"1px solid rgba(255,255,255,.12)"}}><span>{invite.sender_name || "A player"} invited you</span><div style={{display:"flex",gap:8}}><button className="online-primary-button" onClick={() => { setInvitationBellOpen(false); respondToLittleChessInvite(invite, true); }} disabled={onlineBusy}>Accept</button><button className="online-secondary-button" onClick={() => respondToLittleChessInvite(invite, false)} disabled={onlineBusy}>Decline</button></div></div>)}
                </section>}
              </div>
              <button className="logout-button" onClick={signOutSharedAccount}>Logout</button>
            </>}
            <button className="update-button" onClick={handleAppUpdate} disabled={appUpdating} aria-label="Check for app updates">{appUpdating ? "Updating…" : "↻ Update"}</button>
          </div>
        </header>
        <section className="mode-hero">
          <div className="hero-board game-choice-art" aria-hidden="true">
            <span className="gold-piece" /><span className="navy-piece" /><span className="gold-piece" /><span className="navy-piece" />
          </div>
          <p className="eyebrow">CHOOSE YOUR GAME</p>
          <h2>Select a Game</h2>
          <p className="game-choice-subtitle">دو گیمز میں سے ایک منتخب کریں</p>
        </section>
