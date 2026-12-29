import "./globals.css";
import Workspace from "@/workspace";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
export const metadata = {
  title: "Apheleon OS · Business Workspace",
  robots: { index: false, follow: false },
  icons: { icon: "/logo.svg" },
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable + " " + GeistMono.variable}>
      <body>
        <Workspace />
        {children}
      </body>
    </html>
  );
}
