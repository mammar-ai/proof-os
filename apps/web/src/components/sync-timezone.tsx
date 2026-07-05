"use client";

import { useEffect } from "react";
import { updateTimezone } from "@/lib/actions/settings";

export function SyncTimezone() {
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    void updateTimezone(tz);
  }, []);

  return null;
}
