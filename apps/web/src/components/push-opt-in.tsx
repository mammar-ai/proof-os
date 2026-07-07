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
  const [status, setStatus] = useState<
    "idle" | "enabling" | "enabled" | "unsupported" | "denied" | "error"
  >("idle");

  async function handleEnable() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("unsupported");
      return;
    }
    setStatus("enabling");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("denied");
        return;
      }
      // Register the worker, then wait for it to become *active*. Registering
      // returns immediately while the worker may still be installing, and
      // pushManager.subscribe() throws "no active Service Worker" if called
      // before then — so gate on navigator.serviceWorker.ready, which resolves
      // only once a registration has an active worker.
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;

      // Reuse an existing subscription if the browser already has one, rather
      // than throwing on a re-subscribe with the same key.
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        }));

      const json = subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const result = await savePushSubscription({ endpoint: json.endpoint, keys: json.keys });
      setStatus(result.ok ? "enabled" : "error");
    } catch (err) {
      console.error("Failed to enable push notifications", err);
      setStatus("error");
    }
  }

  // Push delivery needs a VAPID public key. If the server has none configured
  // (NEXT_PUBLIC_VAPID_PUBLIC_KEY unset), don't offer a button that can only
  // fail — say so plainly instead. See docs/deployment.md §6.
  if (!vapidPublicKey) {
    return (
      <p className="text-sm text-ink-muted">
        Push notifications aren&apos;t configured on this server.
      </p>
    );
  }

  if (status === "enabled") return <p className="text-sm text-ink-muted">Push notifications enabled.</p>;
  if (status === "unsupported") return <p className="text-sm text-ink-muted">Push isn&apos;t supported in this browser.</p>;
  if (status === "denied")
    return (
      <p className="text-sm text-ink-muted">
        Notifications were blocked — enable them in your browser&apos;s site settings.
      </p>
    );

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleEnable}
        disabled={status === "enabling"}
        className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {status === "enabling" ? "Enabling…" : "Enable push notifications"}
      </button>
      {status === "error" && (
        <p className="text-sm text-rating-down">Couldn&apos;t enable push notifications. Please try again.</p>
      )}
    </div>
  );
}
