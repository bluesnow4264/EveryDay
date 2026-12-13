import {sandboxBilling} from "../../../billing.mjs";
import pg from "npm:pg@8.23.1";
import { handleRequest } from "../../../api.mjs";
import { execute } from "../../../circle.js";
import { verifyIdentity } from "../../../shared/auth/everyday.mjs";

const billing = sandboxBilling(Deno.env.get("FAMILYBRIDGE_STRIPE_TEST_KEY"));
const databaseUrl = Deno.env.get("FAMILYBRIDGE_DATABASE_URL");
const databaseUser = databaseUrl ? new URL(databaseUrl).username : "";
const pool = /^familybridge_server(\.jsnkreisuvrieigfprnm)?$/.test(databaseUser)
  ? new pg.Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 8000,
      max: 1,
    })
  : null;
pool?.on("error", (error) => console.error("FamilyBridge database connection", error.name));

async function transact(uid: string, data: unknown) {
  if (!pool) throw new Error("FamilyBridge database connection is not configured");
  const db = await pool.connect();
  let broken = false;
  try {
    await db.query("begin");
    const result = await execute(db, uid, data, billing);
    await db.query("commit");
    return result;
  } catch (error) {
    try {
      await db.query("rollback");
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    db.release(broken);
  }
}

Deno.serve((request) => handleRequest(request, verifyIdentity, transact));
