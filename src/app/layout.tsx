import type { Metadata } from "next";
import { Fraunces, Outfit } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Veyra Dewlight — Returns Agent",
  description:
    "Sandbox e-commerce returns/exchange agent with human-in-the-loop approval for Veyra Dewlight.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${fraunces.variable} ${outfit.variable} antialiased`}>
        <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
          <Link href="/" className="display text-2xl text-[var(--dew-deep)]">
            Veyra Dewlight
          </Link>
          <nav className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-soft)]">
            <Link className="btn btn-ghost" href="/">
              Request return
            </Link>
            <Link className="btn btn-primary" href="/staff">
              Staff queue
            </Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="mx-auto mt-16 w-full max-w-6xl px-5 pb-10 text-sm text-[var(--ink-soft)]">
          Sandbox demo store · Policy-driven returns agent · Human approval required
          before any store write
        </footer>
      </body>
    </html>
  );
}
