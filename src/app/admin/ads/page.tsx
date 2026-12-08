import { AdminShell } from "@/presentation/features/admin/admin-shell";
import { DashboardAdEditor } from "@/presentation/features/admin/dashboard-ad-editor";
import { readDashboardAd } from "@/infrastructure/admin/dashboard-ad";
import { getCurrentUser } from "@/infrastructure/auth/current-user";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AdminAdsPage() {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") notFound();
  const ad = await readDashboardAd();
  return <AdminShell><DashboardAdEditor initialAd={ad} /></AdminShell>;
}
