import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BugTrack",
  description: "Local BugTrack development",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <meta name="referrer" content="no-referrer" />
      </head>
      <body>{children}</body>
    </html>
  );
}
