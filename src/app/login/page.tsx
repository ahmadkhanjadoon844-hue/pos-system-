"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiClientError } from "@/lib/client";
import { Button, Field, Input } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ArrowRight, BarChart3, LockKeyhole, PackageCheck, ShieldCheck, ShoppingBag, Store } from "lucide-react";

interface LoginResponse {
  user: { id: string; name: string; email: string };
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api.post<LoginResponse>("/api/auth/login", { email, password });
      toast("Signed in successfully", "success");
      const next = params.get("next") || "/dashboard";
      router.push(next);
      router.refresh();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : "Unable to sign in";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-white lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden min-h-screen overflow-hidden bg-slate-950 px-12 py-10 text-white lg:flex lg:flex-col xl:px-20">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_15%_15%,rgba(59,130,246,0.25),transparent_42%),radial-gradient(ellipse_at_90%_85%,rgba(14,165,233,0.16),transparent_42%)]" />
        <div className="absolute -right-28 top-1/4 h-96 w-96 rounded-full border border-white/10" />
        <div className="absolute -right-12 top-[32%] h-64 w-64 rounded-full border border-white/10" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-500 shadow-lg shadow-brand-500/30">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold tracking-tight">Meridian</p>
            <p className="text-xs text-slate-400">Retail management</p>
          </div>
        </div>

        <div className="relative my-auto max-w-xl py-16">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            One clear view of your business
          </div>
          <h1 className="text-5xl font-semibold leading-[1.12] tracking-tight xl:text-6xl">
            Make every
            <br />
            sale <span className="text-blue-400">count.</span>
          </h1>
          <p className="mt-6 max-w-md text-base leading-7 text-slate-400">
            The tools you need to serve customers, manage stock, and understand how your business is doing.
          </p>

          <div className="mt-12 grid max-w-lg grid-cols-3 gap-3">
            {[
              { icon: ShoppingBag, label: "Sales", detail: "Checkout & returns" },
              { icon: PackageCheck, label: "Inventory", detail: "Stock at a glance" },
              { icon: BarChart3, label: "Insights", detail: "Reports that help" },
            ].map(({ icon: Icon, label, detail }) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/[0.045] p-4 backdrop-blur-sm">
                <Icon className="h-5 w-5 text-blue-400" />
                <p className="mt-5 text-sm font-medium">{label}</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-slate-400" />
          Your workspace, protected
        </div>
      </section>

      <section className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12 sm:px-8 lg:bg-white">
        <div className="w-full max-w-[420px]">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-lg shadow-brand-600/20">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold tracking-tight text-slate-900">Meridian</p>
              <p className="text-xs text-slate-500">Retail management</p>
            </div>
          </div>

          <div className="mb-8">
            <p className="text-sm font-semibold text-brand-700">WELCOME BACK</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">Sign in to your account</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Enter your details below to access your workspace.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-5">
            {error && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
            <Field label="Email address" required>
              <Input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="h-12 rounded-xl border-slate-200 bg-white px-4"
              />
            </Field>
            <Field label="Password" required>
              <Input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                className="h-12 rounded-xl border-slate-200 bg-white px-4"
              />
            </Field>
            <Button type="submit" className="h-12 w-full rounded-xl shadow-lg shadow-brand-600/15" loading={loading} size="lg">
              Sign in
              {!loading && <ArrowRight className="h-4 w-4" />}
            </Button>
          </form>

          <div className="mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <LockKeyhole className="h-3.5 w-3.5" />
            Secure sign-in to your business workspace
          </div>
          <p className="mt-10 text-center text-xs text-slate-400">© {new Date().getFullYear()} Meridian. Built for better business.</p>
        </div>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading…
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
