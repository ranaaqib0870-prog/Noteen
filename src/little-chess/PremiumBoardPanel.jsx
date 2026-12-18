import React, { useCallback, useEffect, useMemo, useState } from "react";

const ADMIN_EMAIL = "rana.aqib.0870@gmail.com";

export default function PremiumBoardPanel({ client, user, room, busy, onCreatePremiumRoom, onCreateNormalRoom }) {
  const [boards, setBoards] = useState([]);
  const [requests, setRequests] = useState([]);
  const [destinations, setDestinations] = useState([]);
  const [method, setMethod] = useState("jazzcash");
  const [reference, setReference] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const selectedDestination = useMemo(
    () => destinations.find((item) => item.payment_method === method),
    [destinations, method]
  );

  const refresh = useCallback(async () => {
    if (!client || !user?.id) return;
    setLoading(true);
    try {
      const [boardResult, requestResult, destinationResult] = await Promise.all([
        client.from("premium_boards").select("id,owner_id,matches_used,match_limit,status,created_at").eq("owner_id", user.id).order("created_at", { ascending: false }),
        client.from("premium_payment_requests").select("id,user_id,payment_method,transaction_reference,amount_pkr,status,created_at").eq("status", "pending").order("created_at", { ascending: true }),
        client.from("premium_payment_destinations").select("payment_method,display_name,account_title,iban").eq("enabled", true).order("payment_method")
      ]);
      if (boardResult.error) throw boardResult.error;
      if (requestResult.error && isAdmin) throw requestResult.error;
      if (destinationResult.error) throw destinationResult.error;
      const availableDestinations = destinationResult.data || [];
      setBoards(boardResult.data || []);
      setRequests(isAdmin ? (requestResult.data || []) : []);
      setDestinations(availableDestinations);
      setMethod((currentMethod) =>
        availableDestinations.some((item) => item.payment_method === currentMethod) || !availableDestinations.length
          ? currentMethod
          : availableDestinations[0].payment_method
      );
    } catch (error) {
      setStatus(error.message || "Premium service is not enabled yet.");
    } finally {
      setLoading(false);
    }
  }, [client, user?.id, isAdmin]);

  useEffect(() => { refresh(); }, [refresh]);

  const copyIban = async () => {
    if (!selectedDestination?.iban) return;
    try {
      await navigator.clipboard.writeText(selectedDestination.iban);
      setStatus(`${selectedDestination.display_name} IBAN copied.`);
    } catch {
      setStatus("Copy is unavailable on this device. Please select and copy the IBAN manually.");
    }
  };

  const submitPayment = async (event) => {
    event.preventDefault();
    if (!selectedDestination || !reference.trim()) return;
    setLoading(true);
    setStatus("");
    try {
      const { error } = await client.rpc("submit_premium_board_payment", {
        p_payment_method: method,
        p_transaction_reference: reference.trim()
      });
      if (error) throw error;
      setReference("");
      setStatus("Payment reference submitted. Your Premium Board will activate after admin verification.");
      await refresh();
    } catch (error) {
      setStatus(error.message || "Could not submit the payment reference.");
    } finally {
      setLoading(false);
    }
  };

  const review = async (id, approve) => {
    setLoading(true);
    setStatus("");
    try {
      const { error } = await client.rpc("review_premium_board_payment", {
        p_request_id: id, p_approve: approve, p_admin_note: null
      });
      if (error) throw error;
      setStatus(approve ? "Payment approved. A four-match board has been issued." : "Payment request rejected.");
      await refresh();
    } catch (error) {
      setStatus(error.message || "Could not review this payment request.");
    } finally { setLoading(false); }
  };

  const activeBoards = boards.filter((board) => board.status === "active" && board.matches_used < board.match_limit);

  return (
    <section className="premium-board-panel">
      <div className="premium-board-heading">
        <strong>♛ Premium Board</strong>
        <span>Rs. 10 · 4 completed matches</span>
      </div>
      <p className="premium-board-note">A purchased board gives the owner and opponent four shared completed matches. Exiting or abandoning a match does not use a credit.</p>\n\n      <div className="premium-normal-play">\n        <strong>Normal Play Online · Free</strong>\n        <p>Play a regular online match without buying a Premium Board.</p>\n        <button className="online-primary-button" type="button" onClick={onCreateNormalRoom} disabled={busy || loading || Boolean(room)}>\n          {busy ? "Connecting…" : room ? "Room already open" : "Play Normal Online"}\n        </button>\n      </div>

      {activeBoards.length > 0 ? (
        <div className="premium-board-list">
          {activeBoards.map((board) => (
            <div className="premium-board-item" key={board.id}>
              <div><strong>Premium board</strong><small>{Math.max(0, board.match_limit - board.matches_used)} of 4 matches remaining</small></div>
              <span className="premium-board-count">{board.matches_used}/4</span>
            </div>
          ))}
          <button className="online-primary-button" onClick={() => onCreatePremiumRoom(activeBoards[0].id)} disabled={busy || loading || Boolean(room)}>
            {room ? "Room already open" : "Start Premium Match"}
          </button>
        </div>
      ) : (
        <div className="premium-board-empty">You do not have an active Premium Board yet.</div>
      )}

      <form className="premium-payment-form" onSubmit={submitPayment}>
        <strong>Buy a Premium Board · Rs. 10</strong>
        {selectedDestination ? (
          <>
            <p>Send exactly Rs. 10 using the selected method. These receiving details are shown only inside the Premium Board payment section.</p>
            <div className="premium-payment-destination">
              <strong>{selectedDestination.display_name}</strong>
              {selectedDestination.account_title && <small>Account title: {selectedDestination.account_title}</small>}
              <code>{selectedDestination.iban}</code>
              <button className="premium-copy-iban" type="button" onClick={copyIban} disabled={loading}>Copy IBAN</button>
            </div>
            <div className="premium-payment-fields">
              <select value={method} onChange={(event) => setMethod(event.target.value)} aria-label="Payment method" disabled={loading}>
                {destinations.map((item) => <option key={item.payment_method} value={item.payment_method}>{item.display_name}</option>)}
              </select>
              <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Transaction reference after payment" aria-label="Transaction reference" maxLength={100} disabled={loading} />
            </div>
            <button className="online-primary-button" type="submit" disabled={loading || !reference.trim()}>
              {loading ? "Please wait…" : "Submit payment reference"}
            </button>
            <small>Board activates only after the administrator verifies the payment. Do not share your wallet PIN or OTP.</small>
          </>
        ) : (
          <>
            <p>Payment details are not configured in the secure Premium Board settings yet. Do not send money until account details appear here.</p>
            <button className="online-secondary-button" type="button" disabled>Payment setup pending</button>
          </>
        )}
      </form>

      {isAdmin && (
        <div className="premium-admin-review">
          <div className="premium-admin-title">Admin · Pending payments</div>
          {requests.length === 0 ? <p>No pending payment requests.</p> : requests.map((request) => (
            <div className="premium-request-row" key={request.id}>
              <div><strong>{request.payment_method === "jazzcash" ? "JazzCash" : "Easypaisa"} · Rs. {request.amount_pkr}</strong><small>Reference: {request.transaction_reference}</small><small>User: {request.user_id}</small></div>
              <div className="premium-request-actions">
                <button className="online-primary-button" onClick={() => review(request.id, true)} disabled={loading}>Approve</button>
                <button className="online-secondary-button" onClick={() => review(request.id, false)} disabled={loading}>Reject</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {status && <p className="premium-board-status" role="status">{status}</p>}
      <button className="premium-refresh-button" onClick={refresh} disabled={loading}>{loading ? "Loading…" : "Refresh Premium status"}</button>
    </section>
  );
}
