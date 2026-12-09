import { DUMMY_CREDENTIALS, getServerSession } from "@/lib/auth";
import { getWardDashboard } from "@/lib/ward-store";
import { LandingPortal } from "@/components/LandingPortal";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const [wardData, existingSession] = await Promise.all([
    getWardDashboard(),
    getServerSession(),
  ]);

  return (
    <LandingPortal
      currentSimDay={wardData.currentSimDay}
      simDateLabel={wardData.simDateLabel}
      storageMode={wardData.storageMode}
      metrics={wardData.metrics}
      existingSession={existingSession}
      demoCredentials={DUMMY_CREDENTIALS}
    />
  );
}
