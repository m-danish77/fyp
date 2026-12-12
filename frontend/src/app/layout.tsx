import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { AppNavbar } from "@/components/AppNavbar";
import { SessionRestoreIndicator } from "@/components/SessionRestoreIndicator";
import { AuthProvider } from "@/context/AuthContext";
import { RealtimeProvider } from "@/context/RealtimeContext";
import "./globals.css";

const THEME_SCRIPT = `(function(){try{var k="psx-theme";var stored=localStorage.getItem(k);var dark=stored?stored==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;var root=document.documentElement;root.classList.toggle("dark",dark);root.style.colorScheme=dark?"dark":"light";}catch(e){}})();`;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PSX Simulator - Pakistani Stock Trading Simulator",
  description:
    "Academic Pakistani stock trading and portfolio management simulator using virtual money.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-slate-50 font-sans text-slate-900 transition-colors duration-200">
        <AuthProvider>
          <RealtimeProvider>
            <Suspense
              fallback={<div className="h-20 border-b border-slate-200 bg-white" />}
            >
              <AppNavbar />
            </Suspense>
            <SessionRestoreIndicator />
            <div className="flex flex-1 flex-col">{children}</div>
          </RealtimeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
