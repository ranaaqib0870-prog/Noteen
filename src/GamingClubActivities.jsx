import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

const panelStyle = { marginTop: 14, padding: 13, borderRadius: 12, background: "rgba(255,255,255,.05)", border: "1px solid rgba(218,190,130,.22)" };
const actionStyle = { border: "1px solid rgba(218,190,130,.55)", borderRadius: 10, padding: "9px 12px", minHeight: 38, background: "linear-gradient(135deg,#d9b86f,#a77b3e)", color: "#172b42", fontWeight: 800, cursor: "pointer" };
const secondaryStyle = { border: "1px solid rgba(218,190,130,.4)", borderRadius: 10, padding: "8px 11px", minHeight: 36, background: "rgba(255,255,255,.07)", color: "#f7f0df", fontWeight: 700, cursor: "pointer" };

export default function GamingClubActivities({ getClient, user, onlinePlayers = [], onChallenge, onOpenMatch }) {
  const [tournaments, setTournaments] = useState([]);
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [title, setTitle] = useState("");
  const [capacity, setCapacity] = useState(4);
  const [game, setGame] = useState("no-teen");
  const [stakeAmount, setStakeAmount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const getClientRef = useRef(getClient);
  getClientRef.current = getClient;

  const displayName = useMemo(() => {
    const meta = user?.user_metadata || {};
    return (meta.full_name || meta.name || meta.preferred_username || user?.email?.split("@")[0] || "Player").slice(0, 32);
  }, [user]);

  const refresh = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const client = await getClientRef.current();
      const { data: eventRows, error: eventError } = await client.from("gaming_tournaments")
        .select("id,title,game,capacity,status,created_by,created_at,started_at,completed_at")
        .in("status", ["open", "active", "completed"])
        .order("created_at", { ascending: false }).limit(20);
      if (eventError) throw eventError;
      const ids = (eventRows || []).map((item) => item.id);
      let playerRows = [];
      let matchRows = [];
      if (ids.length) {
        const [p, m] = await Promise.all([
          client.from("gaming_tournament_players").select("tournament_id,user_id,display_name,seed").in("tournament_id", ids),
          client.from("gaming_tournament_matches").select("id,tournament_id,round_number,match_number,player1_id,player2_id,room_id,winner_id,status").in("tournament_id", ids).order("round_number").order("match_number")
        ]);
        if (p.error) throw p.error;
        if (m.error) throw m.error;
        playerRows = p.data || [];
        matchRows = m.data || [];
      }
      setTournaments(eventRows || []);
      setPlayers(playerRows);
      setMatches(matchRows);
    } catch (error) {
      setMessage(error.message || "Gaming Club activities could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { refresh(); }, [refresh]);

  const createTournament = async () => {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const client = await getClient();
      const { error } = await client.rpc("create_gaming_tournament", {
        p_title: title.trim(),
        p_capacity: Number(capacity),
        p_display_name: displayName,
        p_game: game
      });
      if (error) throw error;
      setTitle("");
      setMessage("Tournament created. Invite friends to fill the remaining seats.");
      await refresh();
    } catch (error) {
      setMessage(error.message || "Could not create the tournament.");
    } finally { setBusy(false); }
  };

  const joinTournament = async (tournamentId) => {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const client = await getClient();
      const { error } = await client.rpc("join_gaming_tournament", {
        p_tournament_id: tournamentId,
        p_display_name: displayName
      });
      if (error) throw error;
      setMessage("You joined the tournament.");
      await refresh();
    } catch (error) {
      setMessage(error.message || "Could not join this tournament.");
    } finally { setBusy(false); }
  };

  const nameFor = (id) => players.find((p) => p.user_id === id)?.display_name || (id === user?.id ? displayName : "Player");
  const onlineFriends = onlinePlayers.filter((p) => p.user_id && p.user_id !== user?.id).slice(0, 6);

  return <div>
    <section style={panelStyle}>
      <strong style={{ color: "#f2d69b" }}>🤝 Challenge a friend</strong>
      <p style={{ fontSize: 12, lineHeight: 1.5, opacity: .78, margin: "6px 0 10px" }}>Send a Little Chess invitation. Challenge stakes are optional virtual coins only.</p>
      <label style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:8,fontSize:12}}><span>Stake per player <small style={{display:"block",opacity:.65}}>Earned Coins only</small></span><select value={stakeAmount} onChange={(e)=>setStakeAmount(Number(e.target.value))} style={{padding:7,borderRadius:8,background:"#172b42",color:"#f7f0df",border:"1px solid rgba(218,190,130,.3)"}}><option value={0}>No stake</option><option value={10}>10 coins</option><option value={25}>25 coins</option><option value={50}>50 coins</option><option value={100}>100 coins</option></select></label>
      {onlineFriends.length ? onlineFriends.map((friend) => <div key={friend.user_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "7px 0", borderTop: "1px solid rgba(255,255,255,.08)" }}>
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>🟢 {friend.username || "Online player"}</span>
        <button type="button" style={secondaryStyle} disabled={busy} onClick={() => onChallenge?.(friend, stakeAmount)}>Challenge</button>
      </div>) : <p style={{ fontSize: 12, opacity: .7, margin: 0 }}>No friends online right now. Open See Online when your friends sign in.</p>}
    </section>

    <section style={panelStyle}>
      <strong style={{ color: "#f2d69b" }}>🏆 Create a tournament</strong>
      <p style={{ fontSize: 12, lineHeight: 1.5, opacity: .78, margin: "6px 0 10px" }}>NO TEEN or Little Chess knockout bracket · no entry fee or tournament stakes.</p>
      <input aria-label="Tournament name" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 48))} placeholder="Tournament name" maxLength={48} style={{ width: "100%", boxSizing: "border-box", minHeight: 40, padding: "9px 11px", borderRadius: 9, border: "1px solid rgba(218,190,130,.3)", background: "rgba(0,0,0,.18)", color: "inherit", marginBottom: 8 }} />
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <select aria-label="Tournament game" value={game} onChange={(e)=>setGame(e.target.value)} style={{ flex: 1, minHeight: 40, padding: 8, borderRadius: 9, border: "1px solid rgba(218,190,130,.3)", background: "#172b42", color: "#f7f0df" }}><option value="no-teen">NO TEEN</option><option value="little-chess">Little Chess</option></select>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <select aria-label="Tournament size" value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} style={{ flex: 1, minHeight: 40, padding: 8, borderRadius: 9, border: "1px solid rgba(218,190,130,.3)", background: "#172b42", color: "#f7f0df" }}>
          <option value={4}>4 players</option><option value={8}>8 players</option><option value={16}>16 players</option>
        </select>
        <button type="button" style={actionStyle} onClick={createTournament} disabled={busy || title.trim().length < 3}>{busy ? "Please wait…" : "Create"}</button>
      </div>
    </section>

    <section style={panelStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong style={{ color: "#f2d69b" }}>🎮 Tournaments</strong>
        <button type="button" style={{ ...secondaryStyle, minHeight: 30, padding: "5px 9px" }} onClick={refresh} disabled={loading}>↻ Refresh</button>
      </div>
      {loading ? <p style={{ fontSize: 12, opacity: .7 }}>Loading tournaments…</p> : !tournaments.length ? <p style={{ fontSize: 12, opacity: .7 }}>No open tournaments. Create one and invite your friends.</p> : tournaments.map((event) => {
        const eventPlayers = players.filter((p) => p.tournament_id === event.id);
        const eventMatches = matches.filter((m) => m.tournament_id === event.id);
        const joined = eventPlayers.some((p) => p.user_id === user?.id);
        const myMatches = eventMatches.filter((m) => m.player1_id === user?.id || m.player2_id === user?.id);
        return <div key={event.id} style={{ borderTop: "1px solid rgba(255,255,255,.1)", padding: "11px 0 3px", marginTop: 9 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "start" }}>
            <div><b>{event.title}</b><small style={{ display: "block", opacity: .68, marginTop: 3 }}>{event.capacity}-player {event.game === "no-teen" ? "NO TEEN" : "Little Chess"} bracket · {event.status === "open" ? "Registration open" : event.status === "completed" ? "Completed" : "Tournament running"}</small></div>
            <b style={{ color: "#f2d69b", whiteSpace: "nowrap" }}>{eventPlayers.length}/{event.capacity}</b>
          </div>
          <div style={{ height: 6, borderRadius: 9, background: "rgba(255,255,255,.1)", overflow: "hidden", margin: "8px 0" }}><div style={{ height: "100%", width: Math.min(100, eventPlayers.length / event.capacity * 100) + "%", background: "#d9b86f" }} /></div>
          {eventPlayers.map((p) => <small key={p.user_id} style={{ display: "inline-block", margin: "2px 8px 2px 0", opacity: .78 }}>{p.seed ? p.seed + ". " : "• "}{p.display_name}</small>)}
          {event.status === "open" && !joined && <button type="button" style={{ ...actionStyle, display: "block", width: "100%", marginTop: 8 }} disabled={busy || eventPlayers.length >= event.capacity} onClick={() => joinTournament(event.id)}>Join Tournament</button>}
          {event.status === "open" && joined && <small style={{ display: "block", marginTop: 8, color: "#e7cb91" }}>You are registered. The bracket starts automatically when all seats are filled.</small>}
          {(event.status === "active" || event.status === "completed") && <div style={{ marginTop: 9, display: "grid", gap: 7 }}>
            {myMatches.map((match) => <div key={match.id} style={{ padding: 9, borderRadius: 9, background: "rgba(0,0,0,.14)" }}>
              <small style={{ opacity: .7 }}>Round {match.round_number} · Match {match.match_number}</small>
              <div style={{ fontSize: 12, margin: "4px 0 7px" }}>{nameFor(match.player1_id)} vs {nameFor(match.player2_id)}</div>
              {match.status === "completed" ? <b style={{ color: "#e7cb91", fontSize: 12 }}>Winner: {nameFor(match.winner_id)}</b> : match.status === "ready" || match.status === "playing" ? <button type="button" style={secondaryStyle} onClick={() => onOpenMatch?.(match.id, event.game)} disabled={busy}>Open Match</button> : <small style={{ opacity: .7 }}>Waiting for previous round…</small>}
            </div>)}
            {!myMatches.length && <small style={{ opacity: .72 }}>Your next opponent will appear here when the previous round is complete.</small>}
          </div>}
        </div>;
      })}
    </section>
    {message && <p role="status" style={{ fontSize: 12, lineHeight: 1.45, color: "#f2d69b", margin: "10px 0 0" }}>{message}</p>}
    <p style={{ fontSize: 11, opacity: .58, margin: "10px 0 0" }}>Tournaments are skill-based matches. Coins remain virtual rewards only; there are no wagers, cash prizes or withdrawals.</p>
  </div>;
}
