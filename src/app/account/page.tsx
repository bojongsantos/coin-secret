import { redirect } from "next/navigation";
import { getCurrentUser } from "@/infrastructure/auth/current-user";
import { AccountModule } from "@/presentation/features/account/account-module";
import { AppShell } from "@/presentation/layout/app-shell";
import { GoogleLink } from "@/presentation/features/auth/google-link";
import { googleProvider } from "@/infrastructure/auth/google-config";
import { prisma } from "@/infrastructure/database/prisma";

export const metadata = { title: "Account settings", robots: { index: false, follow: false } };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account");
  const canLink = Boolean(googleProvider) && user.emailVerified;
  const accounts = await prisma.account.findMany({
    where: {
      userId: user.id,
      OR: [{ providerId: "google" }, { providerId: "credential", password: { not: null } }],
    },
    select: { providerId: true },
  });
  const linked = accounts.some(account => account.providerId === "google");
  const hasPassword = accounts.some(account => account.providerId === "credential");
  const failed = canLink && (await searchParams).google === "failed";
  return (
    <AppShell>
      <AccountModule
        key={user.id}
        user={user}
        hasPassword={hasPassword}
        googleLink={canLink && <GoogleLink linked={linked} failed={failed} />}
      />
    </AppShell>
  );
}
