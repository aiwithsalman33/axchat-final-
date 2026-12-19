"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { authClient, authErrorMessage } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CheckCircle, ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { isCaptchaError, useAuthCaptcha } from "@/components/auth/auth-captcha";

export default function ForgotPasswordPage() {
  const t = useTranslations("ForgotPasswordPage");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const captcha = useAuthCaptcha();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captcha.ready) return;
    setError(null);
    setLoading(true);

    // The emailed link goes to /api/auth/reset-password/<token>, which
    // checks the token and redirects to /reset-password?token=… (or
    // ?error=INVALID_TOKEN). Same response whether or not the address
    // has an account, so this can't be used to probe for users.
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: "/reset-password",
      fetchOptions: captcha.fetchOptions,
    });

    if (error) {
      captcha.reset();
      setError(
        isCaptchaError(error)
          ? captcha.failedMessage
          : error.status === 429
          ? t("tooManyAttempts")
          : authErrorMessage(error, t("resetFailed")),
      );
      setLoading(false);
      return;
    }

    setSuccess(true);
    setLoading(false);
  };

  if (success) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
        <Card className="w-full max-w-md px-2 py-7 sm:px-4 lg:border-0">
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft">
              <CheckCircle className="size-6 text-link" />
            </div>
            <CardTitle className="text-2xl">
              {t("checkEmailTitle")}
            </CardTitle>
            <CardDescription>
              {t.rich("checkEmailDesc", {
                email,
                strong: (chunks) => (
                  <span className="text-foreground">{chunks}</span>
                ),
              })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/login">
              <Button
                variant="outline"
                className="w-full"
              >
                {t("backToSignIn")}
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md px-2 py-7 sm:px-4 lg:border-0">
        <CardHeader className="items-center text-center">
          <div className="lg:hidden"><BrandLogo className="mx-auto mb-3 h-12" priority /></div>
          <CardTitle className="text-2xl">{t("title")}</CardTitle>
          <CardDescription>
            {t("desc")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleReset} className="flex flex-col gap-4">
            {error && (
              <div className="rounded-lg border border-status-critical/20 bg-status-critical-bg px-4 py-3 text-sm text-status-critical-text">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="email">
                {t("emailLabel")}
              </Label>
              <Input
                id="email"
                type="email"
                placeholder={t("emailPlaceholder")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="focus-visible:border-primary"
              />
            </div>

            {captcha.widget}

            <Button
              type="submit"
              disabled={loading || !captcha.ready}
              className="mt-2 h-10 w-full"
            >
              {loading ? t("sending") : t("sendLink")}
            </Button>
          </form>

          <Link
            href="/login"
            className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            {t("backToSignIn")}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
