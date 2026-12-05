import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

/** Base SQLite jetable dédiée aux tests (jamais la base de dev). */
export default function setup() {
  const file = path.resolve(__dirname, "../prisma/test.db");
  rmSync(file, { force: true });
  rmSync(`${file}-journal`, { force: true });
  execSync("npx prisma db push --skip-generate", { env: { ...process.env, DATABASE_URL: "file:./test.db" }, stdio: "ignore" });
}
