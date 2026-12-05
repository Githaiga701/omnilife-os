import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { AnimatedBackground } from "@/components/layout/animated-background";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { checkEnv } from "@/lib/env";

checkEnv();

export const metadata: Metadata = {
  title: "OmniLife OS",
  description: "Your autonomous personal operating system.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased" suppressHydrationWarning>
        <ThemeProvider>
          <AnimatedBackground />
          {children}
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
