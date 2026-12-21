import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
for (const key of ["APIFY_TOKEN", "THEIRSTACK_API_KEY"]) delete process.env[key];
process.env.CLAUDE_CODE_OAUTH_TOKEN = "test-token";
