import { redirect } from "next/navigation";
import { getCurrentUser } from "@/infrastructure/auth/current-user";
import { AccountModule } from "@/presentation/features/account/account-module";
import { AppShell } from "@/presentation/layout/app-shell";
import { GoogleLink } from "@/presentation/features/auth/google-link";
import { googleProvider } from "@/infrastructure/auth/google-config";
import { prisma } from "@/infrastructure/database/prisma";

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account");
  const canLink = Boolean(googleProvider) && user.emailVerified;
  const linked = canLink && Boolean(await prisma.account.findFirst({
    where: { userId: user.id, providerId: "google" },
    select: { id: true },
  }));
  const failed = canLink && (await searchParams).google === "failed";
  return (
    <AppShell>
      <AccountModule user={user} googleLink={canLink && <GoogleLink linked={linked} failed={failed} />} />
    </AppShell>
  );
}
