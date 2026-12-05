import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Marketscope — Market intelligence propulsée par DataForSEO",
  description: "Analysez votre marché, vos concurrents et la demande de recherche en quelques secondes.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
