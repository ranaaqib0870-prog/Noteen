import React, { useCallback, useEffect, useMemo, useState } from "react";

const ADMIN_EMAIL = "rana.aqib.0870@gmail.com";

export default function PremiumBoardPanel({ client, user, room, busy, onCreatePremiumRoom, onCreateNormalRoom }) {
  const [boards, setBoards] = useState([]);
  const [requests, setRequests] = useState([]);
  const [adminRequests, setAdminRequests] = useState([]);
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
      const [boardResult, ownRequestResult, destinationResult, adminRequestResult] = await Promise.all([
        client.from("premium_boards").select("id,owner_id,matches_used,match_limit,status,created_at").eq("owner_id", user.id).order("created_at", { ascending: false }),
        client.from("premium_payment_requests").select("id,payment_method,transaction_reference,amount_pkr,status,created_at,admin_note").eq("user_id", user.id).order("created_at", { ascending: false }).limit(10),
        client.from("premium_payment_destinations").select("payment_method,display_name,account_title,iban").eq("enabled", true).order("payment_method"),
        isAdmin
          ? client.from("premium_payment_requests").select("id,user_id,payment_method,transaction_reference,amount_pkr,status,created_at").eq("status", "pending").order("created_at", { ascending: true })
          : Promise.resolve({ data: [], error: null })
      ]);
      if (boardResult.error) throw boardResult.error;
      if (ownRequestResult.error) throw ownRequestResult.error;
      if (destinationResult.error) throw destinationResult.error;
      if (adminRequestResult.error) throw adminRequestResult.error;
      const availableDestinations = destinationResult.data || [];
      setBoards(boardResult.data || []);
      setRequests(ownRequestResult.data || []);
      setAdminRequests(isAdmin ? (adminRequestResult.data || []) : []);
      setDestinations(availableDestinations);
      setMethod((currentMethod) =>
        availableDestinations.some((item) => item.payment_method === currentMethod) || !availableDestinations.length
          ? currentMethod
          : availableDestinations[0].payment_method
      );
    } catch (error) {
      setStatus(error.message || "Premium service could not be loaded. Please refresh.");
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
      setStatus("Payment reference submitted. Your board activates after admin verification.");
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
  const paymentStatus = (value) => ({ pending: "Waiting for admin verification", approved: "Approved · board issued", rejected: "Rejected · contact admin" }[value] || value);

  return (
    <section className="premium-board-panel">
      <div className="premium-board-heading">
        <strong>♛ Premium Board</strong>
        <span>Rs. 10 · 4 completed matches</span>
      </div>
      <p className="premium-board-note">One purchased board gives the owner and opponent four shared completed matches. Abandoned or unfinished matches do not use a credit.</p>

      <div className="premium-normal-play">
        <strong>Normal Play Online · Free</strong>
        <p>Play a regular online match without purchasing a Premium Board.</p>
        <button className="online-primary-button" type="button" onClick={onCreateNormalRoom} disabled={busy || loading || Boolean(room)}>
          {busy ? "Connecting…" : room ? "Room already open" : "Play Normal Online"}
        </button>
      </div>

      <div className="premium-board-list">
        {activeBoards.length > 0 ? activeBoards.map((board) => (
          <div className="premium-board-item" key={board.id}>
            <div><strong>Premium board</strong><small>{Math.max(0, board.match_limit - board.matches_used)} of {board.match_limit} matches remaining</small></div>
            <span className="premium-board-count">{board.matches_used}/{board.match_limit}</span>
          </div>
        )) : <div className="premium-board-empty">You do not have an active Premium Board yet.</div>}
        {activeBoards.length > 0 && (
          <button className="online-primary-button" onClick={() => onCreatePremiumRoom(activeBoards[0].id)} disabled={busy || loading || Boolean(room)}>
            {room ? "Room already open" : "Start Premium Match"}
          </button>
        )}
      </div>

      <form className="premium-payment-form" onSubmit={submitPayment}>
        <strong>Buy a Premium Board · Rs. 10</strong>
        {selectedDestination ? (
          <>
            <p>Send exactly Rs. 10 using the selected method. Verify the recipient details in your wallet before confirming payment.</p>
            <div className="premium-payment-destination">
              <strong>{selectedDestination.display_name}</strong>
              {selectedDestination.account_title
                ? <small>Account title: {selectedDestination.account_title}</small>
                : <small className="premium-account-warning">Account title is not configured. Verify the recipient name in your wallet before paying.</small>}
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
            <small>Board activates only after admin verification. Never share your wallet PIN or OTP.</small>
          </>
        ) : (
          <>
            <p>Payment details are not configured. Do not send money until the receiving account details appear here.</p>
            <button className="online-secondary-button" type="button" disabled>Payment setup pending</button>
          </>
        )}
      </form>

      {requests.length > 0 && (
        <div className="premium-payment-history">
          <strong>Your payment requests</strong>
          {requests.map((request) => (
            <div className="premium-history-row" key={request.id}>
              <span>{request.payment_method === "jazzcash" ? "JazzCash" : "Easypaisa"} · Rs. {request.amount_pkr}</span>
              <small>Reference: {request.transaction_reference}</small>
              <small>{paymentStatus(request.status)}</small>
            </div>
          ))}
        </div>
      )}

      {isAdmin && (
        <div className="premium-admin-review">
          <div className="premium-admin-title">Admin · Pending payments</div>
          {adminRequests.length === 0 ? <p>No pending payment requests.</p> : adminRequests.map((request) => (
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
