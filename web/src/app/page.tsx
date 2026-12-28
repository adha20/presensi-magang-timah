"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/components/providers/app-store-provider";
import { getHomePathForRole } from "@/services/auth.service";

export default function HomePage() {
  const router = useRouter();
  const { session, authReady } = useAppStore();

  useEffect(() => {
    if (!authReady) return;
    if (session?.user) {
      router.replace(getHomePathForRole(session.user.role));
    } else {
      router.replace("/login");
    }
  }, [authReady, session, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-app-bg">
      <p className="text-[14px] text-text-muted">Memuat portal PT TIMAH...</p>
    </div>
  );
}

