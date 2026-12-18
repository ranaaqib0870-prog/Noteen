import React, { useCallback, useEffect, useState } from "react";

const ADMIN_EMAIL = "rana.aqib.0870@gmail.com";

export default function PremiumBoardPanel({ client, user, room, busy, onCreatePremiumRoom }) {
  const [boards, setBoards] = useState([]);
  const [requests, setRequests] = useState([]);
  const [method, setMethod] = useState("jazzcash");
  const [reference, setReference] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;

  const refresh = useCallback(async () => {
    if (!client || !user?.id) return;
    setLoading(true);
    try {
      const [boardResult, requestResult] = await Promise.all([
        client.from("premium_boards").select("id,owner_id,matches_used,match_limit,status,created_at").eq("owner_id", user.id).order("created_at", { ascending: false }),
        client.from("premium_payment_requests").select("id,user_id,payment_method,transaction_reference,amount_pkr,status,created_at").eq("status", "pending").order("created_at", { ascending: true })
      ]);
      if (boardResult.error) throw boardResult.error;
      if (requestResult.error && isAdmin) throw requestResult.error;
      setBoards(boardResult.data || []);
      setRequests(isAdmin ? (requestResult.data || []) : []);
    } catch (error) {
      setStatus(error.message || "Premium service is not enabled yet.");
    } finally {
      setLoading(false);
    }
  }, [client, user?.id, isAdmin]);

  useEffect(() => { refresh(); }, [refresh]);

  const submitPayment = async (event) => {
    event.preventDefault();
    setStatus("Payment collection is not open yet. The JazzCash/Easypaisa receiving details must be configured first.");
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
      <p className="premium-board-note">A purchased board gives the owner and opponent four shared completed matches. Exiting or abandoning a match does not use a credit.</p>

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
        <p>JazzCash / Easypaisa payment instructions are not configured yet, so payment submission is temporarily disabled. No payment should be sent until the official receiving details appear here.</p>
        <div className="premium-payment-fields">
          <select value={method} onChange={(event) => setMethod(event.target.value)} aria-label="Payment method" disabled>
            <option value="jazzcash">JazzCash</option>
            <option value="easypaisa">Easypaisa</option>
          </select>
          <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Transaction reference (after payment)" disabled aria-label="Transaction reference" />
        </div>
        <button className="online-secondary-button" type="submit" disabled>Payment setup pending</button>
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
