import React, { useCallback, useEffect, useRef, useState } from "react";

export default function PremiumMatchTools({ client, room, user }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [boardBalance, setBoardBalance] = useState(null);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [incomingOffer, setIncomingOffer] = useState(null);
  const [callStatus, setCallStatus] = useState("idle");
  const [messageNotice, setMessageNotice] = useState("");
  const lastMessageIdRef = useRef(0);
  const messageHistoryLoadedRef = useRef(false);
  const remoteAudioRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const lastSignalIdRef = useRef(0);
  const pendingCandidatesRef = useRef([]);

  const opponentId = room?.host_id === user?.id ? room?.guest_id : room?.host_id;
  const active = Boolean(client && user?.id && room?.premium_board_id && room?.status === "playing" && opponentId);

  const loadMessages = useCallback(async () => {
    if (!active) return;
    const { data, error } = await client.from("premium_chat_messages")
      .select("id,sender_id,message,created_at")
      .eq("room_id", room.id).order("id", { ascending: false }).limit(40);
    if (error) { setStatus(error.message || "Chat is not enabled yet."); return; }
    const ordered = (data || []).reverse();
    const incoming = messageHistoryLoadedRef.current ? ordered.filter((item) => item.sender_id !== user?.id && Number(item.id) > lastMessageIdRef.current) : [];
    const newestIncoming = incoming.length ? incoming[incoming.length - 1] : null;
    if (newestIncoming) {
      setMessageNotice(newestIncoming.message);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try { new Notification("Premium Board — New message", { body: newestIncoming.message }); } catch {}
      }
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 880;
          gain.gain.value = 0.045;
          osc.connect(gain); gain.connect(ctx.destination);
          osc.start(); osc.stop(ctx.currentTime + 0.16);
          osc.onended = () => ctx.close().catch(() => {});
        }
      } catch {}
      window.setTimeout(() => setMessageNotice(""), 4500);
    }
    if (ordered.length) lastMessageIdRef.current = Math.max(lastMessageIdRef.current, ...ordered.map((item) => Number(item.id) || 0));
    setMessages(ordered);
  }, [active, client, room?.id, user?.id]);

  const loadBoardBalance = useCallback(async () => {
    if (!active) return;
    const { data, error } = await client.from("premium_boards")
      .select("matches_used,match_limit,status")
      .eq("id", room.premium_board_id)
      .maybeSingle();
    if (!error) setBoardBalance(data || null);
  }, [active, client, room?.premium_board_id]);

  const sendSignal = useCallback(async (signal) => {
    if (!active || !opponentId) return;
    const { error } = await client.from("premium_voice_signals").insert({
      room_id: room.id, sender_id: user.id, recipient_id: opponentId, signal
    });
    if (error) throw error;
  }, [active, client, room?.id, user?.id, opponentId]);

  const cleanupCall = useCallback(() => {
    if (peerRef.current) { peerRef.current.onicecandidate = null; peerRef.current.ontrack = null; peerRef.current.close(); peerRef.current = null; }
    if (localStreamRef.current) { localStreamRef.current.getTracks().forEach((track) => track.stop()); localStreamRef.current = null; }
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    pendingCandidatesRef.current = [];
    setIncomingOffer(null);
    setCallStatus("idle");
  }, []);

  useEffect(() => { lastSignalIdRef.current = 0; pendingCandidatesRef.current = []; cleanupCall(); }, [room?.id, cleanupCall]);

  const makePeer = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    localStreamRef.current = stream;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    peerRef.current = pc;
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    pc.onicecandidate = (event) => {
      if (event.candidate) sendSignal({ type: "candidate", candidate: event.candidate.toJSON() }).catch((error) => setStatus(error.message));
    };
    pc.ontrack = (event) => {
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = event.streams[0];
        remoteAudioRef.current.play().catch(() => setStatus("Tap the audio player to hear your opponent."));
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") setCallStatus("connected");
      if (["failed", "disconnected"].includes(pc.connectionState)) setCallStatus("reconnecting");
      if (pc.connectionState === "closed") setCallStatus("idle");
    };
    return pc;
  }, [sendSignal]);

  const flushCandidates = useCallback(async (pc) => {
    const queued = pendingCandidatesRef.current.splice(0);
    for (const candidate of queued) {
      try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch {}
    }
  }, []);

  const startCall = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") throw new Error("Voice calling is not supported by this browser.");
      setCallStatus("calling");
      const pc = await makePeer();
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal({ type: "offer", sdp: pc.localDescription });
    } catch (error) {
      cleanupCall();
      setStatus(error.message || "Could not start the voice call. Check microphone permission.");
    }
  };

  const acceptCall = async () => {
    if (!incomingOffer) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") throw new Error("Voice calling is not supported by this browser.");
      setCallStatus("connecting");
      const pc = await makePeer();
      await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer.sdp));
      await flushCandidates(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal({ type: "answer", sdp: pc.localDescription });
      setIncomingOffer(null);
    } catch (error) {
      cleanupCall();
      setStatus(error.message || "Could not answer the voice call.");
    }
  };

  const endCall = async () => {
    try { await sendSignal({ type: "hangup" }); } catch {}
    cleanupCall();
  };

  useEffect(() => {
    if (!active) return;
    loadMessages();
    const timer = window.setInterval(loadMessages, 2500);
    return () => window.clearInterval(timer);
  }, [active, loadMessages]);

  useEffect(() => {
    if (!active) { setBoardBalance(null); return; }
    loadBoardBalance();
    const timer = window.setInterval(loadBoardBalance, 5000);
    return () => window.clearInterval(timer);
  }, [active, loadBoardBalance]);


  useEffect(() => {
    if (!active) { cleanupCall(); return; }
    let stopped = false;
    const poll = async () => {
      const { data, error } = await client.from("premium_voice_signals")
        .select("id,sender_id,signal")
        .eq("room_id", room.id).eq("recipient_id", user.id)
        .gt("id", lastSignalIdRef.current).order("id", { ascending: true }).limit(30);
      if (error) { if (!stopped) setStatus(error.message || "Voice connection is not enabled yet."); return; }
      for (const row of data || []) {
        lastSignalIdRef.current = Math.max(lastSignalIdRef.current, Number(row.id) || 0);
        const signal = row.signal || {};
        if (signal.type === "offer" && !peerRef.current) {
          setIncomingOffer(signal);
          setCallStatus("incoming");
        } else if (signal.type === "answer" && peerRef.current && peerRef.current.signalingState === "have-local-offer") {
          try { await peerRef.current.setRemoteDescription(new RTCSessionDescription(signal.sdp)); await flushCandidates(peerRef.current); }
          catch (error) { setStatus(error.message || "Could not connect the voice call."); }
        } else if (signal.type === "candidate") {
          if (peerRef.current?.remoteDescription) {
            try { await peerRef.current.addIceCandidate(new RTCIceCandidate(signal.candidate)); } catch {}
          } else pendingCandidatesRef.current.push(signal.candidate);
        } else if (signal.type === "hangup") cleanupCall();
      }
    };
    poll();
    const timer = window.setInterval(poll, 1200);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [active, client, room?.id, user?.id, cleanupCall, flushCandidates]);

  useEffect(() => () => cleanupCall(), [cleanupCall]);

  const sendMessage = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !active) return;
    setDraft("");
    const { error } = await client.from("premium_chat_messages").insert({ room_id: room.id, sender_id: user.id, message });
    if (error) { setDraft(message); setStatus(error.message || "Message could not be sent."); }
    else loadMessages();
  };

  if (!active) return null;
  return (
    <>
    {incomingOffer && <div className="premium-incoming-call" role="alertdialog" aria-live="assertive">
      <div className="premium-incoming-call-card">
        <strong>📞 Incoming voice call</strong>
        <span>Your opponent is calling you.</span>
        <div>
          <button className="online-primary-button" onClick={acceptCall}>Answer call</button>
          <button className="online-secondary-button" onClick={endCall}>Decline</button>
        </div>
      </div>
    </div>}
    {messageNotice && <div className="premium-message-notice" role="status">💬 New message: {messageNotice}</div>}
    <div className="premium-match-tools">
      <button className="premium-tools-toggle" onClick={() => setOpen((value) => !value)}>💬 Chat & Voice</button>
      {open && <section className="premium-tools-popover">
        <div className="premium-tools-title"><strong>Premium match</strong><button onClick={() => setOpen(false)} aria-label="Close">×</button></div>
        {boardBalance && <small className="premium-board-balance">{Math.max(0, boardBalance.match_limit - boardBalance.matches_used)} of {boardBalance.match_limit} shared matches remaining on this board.</small>}
        <div className="premium-voice-row">
          {typeof Notification !== "undefined" && Notification.permission === "default" && <button type="button" onClick={() => Notification.requestPermission()}>Enable chat notifications</button>}
          {callStatus === "incoming" ? <button className="online-primary-button" onClick={acceptCall}>Answer voice call</button> : null}
          {callStatus === "idle" ? <button className="online-primary-button" onClick={startCall}>📞 Call opponent</button> : null}
          {callStatus !== "idle" && callStatus !== "incoming" ? <span>Voice: {callStatus}</span> : null}
          {callStatus !== "idle" && <button className="online-secondary-button" onClick={endCall}>End call</button>}
        </div>
        <audio ref={remoteAudioRef} autoPlay controls />
        <div className="premium-chat-list" aria-live="polite">
          {messages.length === 0 ? <small>No messages yet. Say hello!</small> : messages.map((message) => (
            <div className={message.sender_id === user.id ? "premium-chat-message mine" : "premium-chat-message"} key={message.id}>
              <span>{message.message}</span>
              <small>{message.sender_id === user.id ? "You" : "Opponent"}</small>
            </div>
          ))}
        </div>
        <form className="premium-chat-form" onSubmit={sendMessage}>
          <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={500} placeholder="Write a message…" />
          <button type="submit" disabled={!draft.trim()}>Send</button>
        </form>
        <small className="premium-voice-disclaimer">Voice uses free STUN-only peer connection; some mobile networks may block calls without a TURN relay.</small>
        {status && <small className="premium-board-status">{status}</small>}
      </section>}
    </div>
    </>
  );
}
