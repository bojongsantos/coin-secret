import { Suspense } from "react";
import { AuthForm } from "@/presentation/features/auth/auth-form";
import { googleProvider } from "@/infrastructure/auth/google-config";

export default function RegisterPage() {
  return <Suspense><AuthForm mode="register" googleEnabled={Boolean(googleProvider)} /></Suspense>;
}
