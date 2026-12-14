import "server-only";
import { headers } from "next/headers";

// There is no approved production submission contract. Only the local browser fixture can exercise POSTs.
export async function canSubmitProductTask() {
  return process.env.NODE_ENV === "development"
    && process.env.BRINTELLIO_PLAYWRIGHT_TASK_FIXTURES === "1"
    && process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:3201"
    && (await headers()).get("x-brintellio-test-task-fixture") === "1";
}
