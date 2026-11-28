import { defineConfig } from "vitest/config";

export default defineConfig({
  // Only the judges' extension build defines a token (vite.config.ts).
  define: { __JUDGES_APP_CHECK_TOKEN__: "null" },
  test: {
    environment: "node",
    include: [
      "src/**/*.integration.test.ts",
      "firebase/tests/**/*.integration.test.ts",
    ],
    passWithNoTests: true,
  },
});
