import {
  createCipheriv,
  createECDH,
  createHmac,
  createPrivateKey,
  randomBytes,
  sign,
} from "node:crypto";

const SUPABASE_URL = "https://wlcdrrclioudyhjxdvce.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Gm-RsiruDqhY8ZjHF3BESg_V9QHiASf";

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized + "=".repeat((4 - normalized.length % 4) % 4), "base64");
}

function encodeBase64Url(value) {
  return Buffer.from(value).toString("base64url");
}

function hkdf(salt, inputKeyMaterial, info, length) {
  const pseudoRandomKey = createHmac("sha256", salt).update(inputKeyMaterial).digest();
  let previous = Buffer.alloc(0);
  let output = Buffer.alloc(0);
  let counter = 1;
  while (output.length < length) {
    previous = createHmac("sha256", pseudoRandomKey)
      .update(Buffer.concat([previous, info, Buffer.from([counter])]))
      .digest();
    output = Buffer.concat([output, previous]);
    counter += 1;
  }
  return output.subarray(0, length);
}

function makeVapidToken(audience) {
  const publicKey = decodeBase64Url(process.env.VAPID_PUBLIC_KEY || "");
  const privateKey = decodeBase64Url(process.env.VAPID_PRIVATE_KEY || "");
  if (publicKey.length !== 65 || privateKey.length !== 32) throw new Error("Push signing keys are not configured.");
  const header = encodeBase64Url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const payload = encodeBase64Url(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: process.env.VAPID_SUBJECT || "https://no-teen-game.vercel.app/",
  }));
  const unsigned = `${header}.${payload}`;
  const key = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      d: encodeBase64Url(privateKey),
      x: encodeBase64Url(publicKey.subarray(1, 33)),
      y: encodeBase64Url(publicKey.subarray(33, 65)),
    },
    format: "jwk",
  });
  const signature = sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" });
  return `${unsigned}.${encodeBase64Url(signature)}`;
}

function encryptPushPayload(subscription, payload) {
  const userPublicKey = decodeBase64Url(subscription.p256dh);
  const authSecret = decodeBase64Url(subscription.auth_secret);
  if (userPublicKey.length !== 65 || authSecret.length < 16) throw new Error("Invalid push subscription keys.");

  const ecdh = createECDH("prime256v1");
  const serverPublicKey = ecdh.generateKeys();
  const sharedSecret = ecdh.computeSecret(userPublicKey);
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    userPublicKey,
    serverPublicKey,
  ]);
  const inputKeyMaterial = hkdf(authSecret, sharedSecret, keyInfo, 32);
  const salt = randomBytes(16);
  const contentEncryptionKey = hkdf(salt, inputKeyMaterial, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16);
  const nonce = hkdf(salt, inputKeyMaterial, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12);
  const plaintext = Buffer.concat([Buffer.from(JSON.stringify(payload), "utf8"), Buffer.from([2])]);
  const cipher = createCipheriv("aes-128-gcm", contentEncryptionKey, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, recordSize, Buffer.from([serverPublicKey.length]), serverPublicKey, ciphertext]);
}

export async function sendWebPush(subscription, payload) {
  const endpoint = new URL(subscription.endpoint);
  const jwt = makeVapidToken(endpoint.origin);
  const body = encryptPushPayload(subscription, payload);
  return fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${jwt}, k=${process.env.VAPID_PUBLIC_KEY}`,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "3600",
      Urgency: "high",
    },
    body,
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  const inviteId = req.body?.inviteId;
  if (!token || typeof inviteId !== "string" || !/^[0-9a-f-]{36}$/i.test(inviteId)) {
    return res.status(400).json({ error: "A valid invitation and signed-in account are required." });
  }

  try {
    const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
    });
    if (!authResponse.ok) return res.status(401).json({ error: "Sign-in required." });

    const targetsResponse = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_game_invite_push_targets`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_invite_id: inviteId }),
    });
    if (!targetsResponse.ok) {
      const detail = await targetsResponse.text();
      console.error("Push target lookup failed:", targetsResponse.status, detail.slice(0, 300));
      return res.status(502).json({ error: "Could not prepare the invitation notification." });
    }

    const targets = await targetsResponse.json();
    const first = targets?.[0];
    if (!first) return res.status(200).json({ ok: true, sent: 0 });

    const game = first.game === "little-chess" ? "Little Chess" : "NO TEEN";
    const payload = {
      title: `${game} — Game Invitation`,
      body: `${first.sender_name || "A player"} invited you to play ${game}.`,
      icon: "/icons/no-teen-app.svg",
      badge: "/icons/no-teen-app.svg",
      tag: `game-invite-${inviteId}`,
      data: {
        inviteId,
        game: first.game === "little-chess" ? "little-chess" : "no-teen",
        roomCode: first.room_code,
      },
      actions: [
        { action: "accept", title: "Accept" },
        { action: "decline", title: "Decline" },
      ],
    };

    const results = await Promise.allSettled(targets.map((target) => sendWebPush(target, payload)));
    const sent = results.filter((item) => item.status === "fulfilled" && item.value.ok).length;
    const expired = results.filter((item) => item.status === "fulfilled" && [404, 410].includes(item.value.status)).length;
    const failed = results.length - sent - expired;
    return res.status(200).json({ ok: true, sent, expired, failed });
  } catch (error) {
    console.error("Push send error:", error?.message || error);
    return res.status(500).json({ error: "Could not send the game notification." });
  }
}
