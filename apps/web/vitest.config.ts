import { defineConfig } from "vitest/config";
import { config } from "dotenv";

// Next.js loads .env.local for the app automatically; Vitest doesn't, so
// integration tests that need NEXT_PUBLIC_SUPABASE_* would otherwise run
// against undefined env vars.
config({ path: ".env.local" });

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
