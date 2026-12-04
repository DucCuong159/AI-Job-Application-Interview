import type { Metadata } from "next";
import type { ReactNode } from "react";
import { APP_NAME } from "@career-os/shared";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Monorepo starter built with Next.js 16, TypeScript Strict Mode, and Tailwind CSS v4"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
