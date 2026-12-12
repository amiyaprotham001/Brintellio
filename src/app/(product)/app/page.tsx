import { OverviewInteractions } from "@/components/dashboard/overview-interactions";
import { dashboardFixtures } from "@/lib/dashboard/fixtures";
import type { DashboardFixtures } from "@/lib/dashboard/fixtures";

export default function OverviewPage() {
  const developmentFixtures: DashboardFixtures | null = process.env.NODE_ENV === "production" ? null : dashboardFixtures;
  return <OverviewInteractions developmentFixtures={developmentFixtures} />;
}
