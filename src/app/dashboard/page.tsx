import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { getWardDashboard } from "@/lib/ward-store";
import { WardDashboard } from "@/components/WardDashboard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/");
  }

  const initialData = await getWardDashboard();
  return <WardDashboard initialData={initialData} session={session} />;
}
