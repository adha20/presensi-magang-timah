"use client";

import React, { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Loader2, Mail, MapPin } from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { getHomePathForRole } from "@/services/auth.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAppStore();

  const [email, setEmail] = useState("dina.lestari@timah.example");
  const [password, setPassword] = useState("password123");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await login(email, password);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      if (res.data) {
        router.push(getHomePathForRole(res.data.user.role));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (role: "admin" | "mentor") => {
    setErrorMsg(null);
    if (role === "admin") {
      setEmail("dina.lestari@timah.example");
    } else {
      setEmail("arif@timah.example");
    }
    setPassword("password123");
  };

  return (
    <div className="min-h-screen w-full bg-white flex flex-col lg:flex-row">
      {/* Panel kiri: foto kantor PT Timah + overlay */}
      <section className="relative lg:w-[47.2%] lg:min-h-screen h-[300px] bg-brand-navy-dark overflow-hidden shrink-0">
        <Image
          src="/images/kantor-timah.png"
          alt="Kantor Pusat PT Timah (Persero) Tbk Pangkalpinang"
          fill
          className="object-cover object-center"
          priority
        />
        {/* Gradien halus agar teks putih terbaca tajam */}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#0d1935]/85 via-[#0d1935]/15 to-transparent"
          aria-hidden="true"
        />

        {/* Logo Timah kiri atas */}
        <div className="absolute left-8 top-8 lg:left-10 lg:top-11 z-10 h-[56px] w-[210px] lg:h-[68px] lg:w-[255px]">
          <Image
            src="/images/logo-timah.png"
            alt="Logo PT TIMAH"
            fill
            className="object-contain object-left"
            priority
          />
        </div>

        {/* Teks hero kiri bawah */}
        <div className="absolute bottom-8 left-8 right-8 lg:bottom-14 lg:left-14 z-10">
          <h1 className="text-[32px] lg:text-[48px] font-bold leading-[1.12] tracking-[-1.2px] text-white drop-shadow-sm">
            Portal Monitoring
            <br />
            Magang
          </h1>
          <p className="mt-3 flex items-center gap-2 text-[14px] lg:text-[17px] font-medium text-[#d9e6f7]">
            <MapPin className="h-[18px] w-[18px] shrink-0" />
            <span>Kantor PT Timah (Persero) Tbk. Pangkalpinang</span>
          </p>
        </div>
      </section>

      {/* Panel kanan: form masuk */}
      <section className="flex flex-1 flex-col items-center justify-between px-6 py-10 lg:px-12 lg:py-12">
        <div className="hidden lg:block h-4" />

        <div className="w-full max-w-[540px] rounded-[20px] bg-highlight px-8 py-11 sm:px-14 sm:py-14">
          <h2 className="text-[30px] sm:text-[34px] font-bold leading-[42px] tracking-[-0.9px] text-brand-navy">
            Masuk ke akun
          </h2>
          <p className="mt-2.5 text-[15px] leading-[22px] text-text-secondary">
            Gunakan akun yang diberikan oleh admin PT Timah (Persero) Tbk.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="login-email" className="text-[14px]">
                Email
              </Label>
              <div className="relative">
                <Input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="nama@timah.example"
                  className="h-[50px] pr-11"
                  required
                />
                <Mail className="pointer-events-none absolute right-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-text-muted" />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="login-password" className="text-[14px]">
                Kata sandi
              </Label>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="•••••••••••"
                  className="h-[50px] pr-11"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-brand-navy cursor-pointer"
                  aria-label={showPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                >
                  {showPassword ? (
                    <EyeOff className="h-[18px] w-[18px]" />
                  ) : (
                    <Eye className="h-[18px] w-[18px]" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 min-h-[28px]">
              <div>
                {errorMsg && (
                  <p className="text-[13px] font-medium text-[#c93b2f]">
                    {errorMsg}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="text-[14px] font-semibold text-brand-teal hover:underline cursor-pointer whitespace-nowrap"
              >
                Lupa kata sandi?
              </button>
            </div>

            <Button type="submit" size="lg" className="h-[50px] w-full" disabled={submitting}>
              {submitting && <Loader2 className="h-[18px] w-[18px] animate-spin" />}
              {submitting ? "Memproses..." : errorMsg ? "Coba lagi" : "Masuk"}
              {!submitting && <ArrowRight className="h-[18px] w-[18px]" />}
            </Button>
          </form>

          <div className="mt-8 border-t border-border-default pt-5">
            <p className="text-[12px] font-medium text-text-muted mb-2.5">
              Akun simulasi demo (kata sandi: <code className="font-semibold text-text-primary">password123</code>)
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fillDemo("admin")}
                className="rounded-[7px] border border-border-control bg-white px-3 py-1.5 text-[12px] font-semibold text-brand-navy hover:bg-surface-subtle cursor-pointer"
              >
                Admin HC · Dina Lestari
              </button>
              <button
                type="button"
                onClick={() => fillDemo("mentor")}
                className="rounded-[7px] border border-border-control bg-white px-3 py-1.5 text-[12px] font-semibold text-brand-teal hover:bg-surface-subtle cursor-pointer"
              >
                Mentor · Arif Pratama
              </button>
            </div>
          </div>
        </div>

        <footer className="mt-8 text-center text-[13px] font-medium text-text-secondary">
          PT Timah (Persero) Tbk
        </footer>
      </section>

      {/* Modal Bantuan Masuk / Lupa Kata Sandi */}
      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Lupa kata sandi?</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-6">
            <p className="text-[14px] leading-[22px] text-text-secondary">
              Hubungi admin Human Capital di unitmu untuk meminta pengaturan ulang kata sandi akun portal. Pendaftaran publik dan pemulihan mandiri ditutup demi keamanan data magang.
            </p>
          </div>
          <DialogFooter>
            <Button onClick={() => setForgotOpen(false)}>
              Kembali ke login
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

