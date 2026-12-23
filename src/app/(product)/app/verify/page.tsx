import { VerifyWorkspace } from "@/components/verify/verify-workspace";
import { canSubmitProductTask } from "@/lib/api/submission-readiness";

export const metadata = { title: "Verify" };

export default async function VerifyPage() {
  return <VerifyWorkspace submissionAvailable={await canSubmitProductTask("verify")} />;
}
