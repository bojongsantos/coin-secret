import { createRequire } from "node:module";
import type { NextConfig } from "next";

// Hostinger wraps next.config.ts as CommonJS before running the Next type check.
const configModule = createRequire(import.meta.url)("../next.config.ts");
export const nextConfig: NextConfig = configModule.default ?? configModule;
