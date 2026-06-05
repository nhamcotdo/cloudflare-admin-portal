import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { TokenProvider } from "@/context/TokenContext";
import DashboardLayout from "@/components/DashboardLayout";

export const metadata: Metadata = {
  title: "Cloudflare Admin Portal",
  description: "Secure, local management portal for Cloudflare DNS, Cache, and Security.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="h-full bg-zinc-950 text-zinc-100">
        <AuthProvider>
          <TokenProvider>
            <DashboardLayout>{children}</DashboardLayout>
          </TokenProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
