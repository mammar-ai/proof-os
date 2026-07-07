"use client";

import { useState } from "react";
import { savePushSubscription } from "@/lib/actions/push-subscription";

// Returns a Uint8Array explicitly backed by a plain ArrayBuffer. TS 5.7+ made
// Uint8Array generic over its backing buffer, and PushManager.subscribe's
// `applicationServerKey` (BufferSource) rejects the ArrayBufferLike-backed
// array that `Uint8Array.from(...)` / an unparameterized annotation infer, so
// allocate a sized array and fill it (inferred as Uint8Array<ArrayBuffer>).
function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export function PushOptIn({ vapidPublicKey }: { vapidPublicKey: string }) {
  const [status, setStatus] = useState<"idle" | "enabling" | "enabled" | "unsupported" | "denied">("idle");

  async function handleEnable() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("unsupported");
      return;
    }
    setStatus("enabling");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setStatus("denied");
      return;
    }
    const registration = await navigator.serviceWorker.register("/sw.js");
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
    const json = subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    const result = await savePushSubscription({ endpoint: json.endpoint, keys: json.keys });
    setStatus(result.ok ? "enabled" : "idle");
  }

  if (status === "enabled") return <p className="text-sm text-ink-muted">Push notifications enabled.</p>;
  if (status === "unsupported") return <p className="text-sm text-ink-muted">Push isn&apos;t supported in this browser.</p>;
  if (status === "denied") return <p className="text-sm text-ink-muted">Notifications were blocked — enable them in your browser&apos;s site settings.</p>;

  return (
    <button onClick={handleEnable} disabled={status === "enabling"} className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg">
      {status === "enabling" ? "Enabling…" : "Enable push notifications"}
    </button>
  );
}
