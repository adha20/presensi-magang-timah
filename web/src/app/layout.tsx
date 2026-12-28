import type { Metadata } from "next";
import { Toaster } from "sonner";
import { AppStoreProvider } from "@/components/providers/app-store-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sistem Presensi & Monitoring Magang — PT TIMAH Tbk",
  description:
    "Portal web Admin HC dan Mentor untuk pengelolaan presensi, jurnal harian, penempatan, dan pemantauan magang PT TIMAH (Persero) Tbk.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased bg-app-bg text-text-primary min-h-screen">
        <AppStoreProvider>
          {children}
          <Toaster
            position="bottom-right"
            richColors
            toastOptions={{
              className: "font-sans border border-border-default",
            }}
          />
        </AppStoreProvider>
      </body>
    </html>
  );
}

