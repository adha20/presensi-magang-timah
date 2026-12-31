"use client";

import React, { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  MapPin,
} from "lucide-react";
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

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

  return (
    <div className="min-h-screen w-full bg-[#f4f7fc] flex flex-col lg:flex-row">
      {/* Panel kiri: foto kantor PT Timah + overlay */}
      <section className="relative lg:w-[47.2%] lg:min-h-screen h-[300px] bg-brand-navy-dark overflow-hidden shrink-0">
        <Image
          src="/images/kantor-timah.png"
          alt="Kantor Pusat PT Timah Tbk Pangkalpinang"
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
            <span>Kantor PT Timah Tbk. Pangkalpinang</span>
          </p>
        </div>
      </section>

      {/* Panel kanan: latar animasi lembut + form masuk glassmorphic */}
      <section className="relative flex flex-1 flex-col items-center justify-between overflow-hidden bg-gradient-to-br from-[#f8fbff] via-[#f1f6fd] to-[#e9f5f7] px-6 py-8 lg:px-12 lg:py-10">
        {/* Latar titik bergerak halus */}
        <div
          className="login-dot-grid pointer-events-none absolute inset-0 opacity-70"
          style={{
            maskImage:
              "radial-gradient(ellipse 85% 80% at 50% 50%, #000 35%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 85% 80% at 50% 50%, #000 35%, transparent 100%)",
          }}
          aria-hidden="true"
        />

        {/* Bola cahaya ambient (aurora) bergerak perlahan */}
        <div
          className="login-blob-1 pointer-events-none absolute -top-24 -right-24 h-[380px] w-[380px] rounded-full bg-[#039aa7]/20 blur-[90px]"
          aria-hidden="true"
        />
        <div
          className="login-blob-2 pointer-events-none absolute -bottom-28 -left-20 h-[360px] w-[360px] rounded-full bg-[#1654ac]/18 blur-[95px]"
          aria-hidden="true"
        />
        <div
          className="login-blob-3 pointer-events-none absolute top-1/2 left-1/2 h-[280px] w-[280px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#19265a]/10 blur-[85px]"
          aria-hidden="true"
        />

        {/* Ornamen cincin & belah ketupat mengambang (selaras motif logo PT Timah) */}
        <div
          className="login-orbit-spin pointer-events-none absolute -right-20 -bottom-20 h-[280px] w-[280px] rounded-full border border-dashed border-brand-teal/20"
          aria-hidden="true"
        />
        <div
          className="login-orbit-spin pointer-events-none absolute -left-24 -top-24 h-[250px] w-[250px] rounded-full border border-brand-navy/10"
          style={{ animationDirection: "reverse", animationDuration: "46s" }}
          aria-hidden="true"
        />
        <div
          className="login-float-slow pointer-events-none hidden sm:block absolute top-[14%] right-[10%] h-10 w-10 rounded-[10px] border border-brand-teal/30 bg-white/40 backdrop-blur-sm shadow-sm"
          aria-hidden="true"
        />
        <div
          className="login-float-slow pointer-events-none hidden sm:block absolute top-[19%] right-[7.5%] h-4 w-4 rounded-[4px] bg-brand-teal/25"
          style={{ animationDelay: "1.4s" }}
          aria-hidden="true"
        />
        <div
          className="login-float-reverse pointer-events-none hidden sm:block absolute bottom-[16%] left-[8%] h-12 w-12 rounded-[12px] border border-action-blue/25 bg-white/45 backdrop-blur-sm shadow-sm"
          aria-hidden="true"
        />
        <div
          className="login-float-reverse pointer-events-none hidden sm:block absolute bottom-[23%] left-[12.5%] h-3.5 w-3.5 rounded-[4px] bg-brand-navy/20"
          style={{ animationDelay: "2s" }}
          aria-hidden="true"
        />

        <div className="hidden lg:block h-4" />

        {/* Kartu login utama */}
        <div className="relative z-10 my-8 w-full max-w-[520px] flex flex-col items-center">
          <div
            className="login-fade-up relative w-full overflow-hidden rounded-[24px] border border-white/90 bg-white/85 px-8 py-10 shadow-[0_24px_60px_-22px_rgba(25,38,90,0.18),0_6px_20px_-8px_rgba(3,154,167,0.12)] backdrop-blur-xl sm:px-12 sm:py-12"
            style={{ animationDelay: "120ms" }}
          >
            <div className="text-center">
              <h2 className="text-[30px] sm:text-[34px] font-bold leading-[42px] tracking-[-0.9px] text-brand-navy">
                Selamat Datang
              </h2>
              <p className="mt-2 text-[14px] leading-[21px] text-text-secondary text-balance">
                Masuk menggunakan akun Admin atau Mentor yang terdaftar.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="login-email" className="text-[14px]">
                  Email
                </Label>
                <div className="relative group">
                  <Input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="nama@timah.example"
                    className="h-[50px] bg-white/95 pr-11 transition-all duration-200 focus-visible:border-brand-teal focus-visible:ring-4 focus-visible:ring-brand-teal/15"
                    required
                  />
                  <Mail className="pointer-events-none absolute right-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-text-muted transition-colors group-focus-within:text-brand-teal" />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="login-password" className="text-[14px]">
                  Kata sandi
                </Label>
                <div className="relative group">
                  <Input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="•••••••••••"
                    className="h-[50px] bg-white/95 pr-11 transition-all duration-200 focus-visible:border-brand-teal focus-visible:ring-4 focus-visible:ring-brand-teal/15"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-brand-navy transition-colors cursor-pointer"
                    aria-label={
                      showPassword
                        ? "Sembunyikan kata sandi"
                        : "Lihat kata sandi"
                    }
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

              <Button
                type="submit"
                size="lg"
                className="login-btn-shimmer group h-[52px] w-full rounded-[12px] text-[15px] shadow-[0_10px_24px_-10px_rgba(25,38,90,0.55)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_-10px_rgba(25,38,90,0.65)] active:translate-y-0"
                disabled={submitting}
              >
                {submitting && (
                  <Loader2 className="h-[18px] w-[18px] animate-spin" />
                )}
                {submitting ? "Memproses..." : errorMsg ? "Coba lagi" : "Masuk"}
                {!submitting && (
                  <ArrowRight className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-1" />
                )}
              </Button>
            </form>
          </div>
        </div>

        <footer className="relative z-10 text-center text-[13px] font-semibold tracking-[0.04em]">
          <span className="login-text-shimmer">PT Timah Tbk</span>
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
              Hubungi administrator magang di unitmu untuk meminta pengaturan
              ulang kata sandi akun portal. Pendaftaran publik dan pemulihan
              mandiri ditutup demi keamanan data magang.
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
