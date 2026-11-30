import type { Metadata } from "next";
import { Geist, Geist_Mono, Poppins } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { RECOVERY_REDIRECT_SCRIPT } from "@/lib/auth/recovery-redirect";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Matches the marketing/internal site at manage.securetecc.com, which sets
// headings and UI chrome in Poppins. Self-hosted via next/font rather than a
// runtime Google Fonts request.
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "SecureTECC Platform",
  description: "Client billing, time tracking, and support tickets for SecureTECC.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      // next-themes writes the theme class here before paint, which the
      // server render can't know about -- the warning is expected, not a bug.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${poppins.variable} h-full antialiased`}
    >
      <head>
        {/* Runs before hydration: a recovery link that Supabase sent to the
            bare origin is forwarded to the page that can handle it, before
            any client exists to consume the fragment. */}
        <script dangerouslySetInnerHTML={{ __html: RECOVERY_REDIRECT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
