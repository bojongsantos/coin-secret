import { Suspense } from "react";
import { AuthForm } from "@/presentation/features/auth/auth-form";
import { googleProvider } from "@/infrastructure/auth/google-config";

export default function LoginPage() {
  return <Suspense><AuthForm mode="login" googleEnabled={Boolean(googleProvider)} /></Suspense>;
}
