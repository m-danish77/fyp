import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { AppNavbar } from "@/components/AppNavbar";
import { AuthProvider } from "@/context/AuthContext";
import { RealtimeProvider } from "@/context/RealtimeContext";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "KitePK — Pakistani Stock Trading Simulator",
  description:
    "Academic Zerodha-inspired Pakistani stock trading and portfolio management simulator using virtual money.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-slate-50 font-sans text-slate-900">
        <AuthProvider>
          <RealtimeProvider>
            <Suspense
              fallback={<div className="h-20 border-b border-slate-200 bg-white" />}
            >
              <AppNavbar />
            </Suspense>
            <div className="flex flex-1 flex-col">{children}</div>
          </RealtimeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
