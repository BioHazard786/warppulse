import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: "../.env" });

export default defineConfig({
  dbCredentials: {
    url: process.env.WARPPULSE_DB_PATH ?? "./data/warppulse.db",
  },
  dialect: "sqlite",
  out: "./drizzle",
  schema: ["./src/db/auth-schema.ts", "./src/db/schema.ts"],
});
