"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { PasswordRequirements } from "@/components/PasswordRequirements";
import { formatPKR } from "@/data/mockDashboard";
import { ApiError } from "@/lib/api";
import { requestPasswordChange } from "@/lib/authApi";
import { getPasswordValidationError } from "@/lib/passwordPolicy";
import { AccountSummary, AuthUser } from "@/types/auth";

function ProfileDetailsForm({
  user,
  account,
  token,
  updateProfile,
  logout,
}: {
  user: AuthUser;
  account: AccountSummary | null;
  token: string | null;
  updateProfile: (payload: { fullName: string }) => Promise<void>;
  logout: () => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwMsgTone, setPwMsgTone] = useState<"success" | "warning">("success");
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setSavingProfile(true);
    try {
      await updateProfile({ fullName });
      setProfileMsg("Profile updated successfully.");
    } catch (err) {
      setProfileErr(
        err instanceof ApiError ? err.message : "Failed to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);

    const passwordError = getPasswordValidationError(newPassword);
    if (passwordError) {
      setPwErr(passwordError);
      return;
    }

    if (!token) {
      setPwErr("Your session has expired. Please sign in again.");
      return;
    }

    setSavingPw(true);
    try {
      const result = await requestPasswordChange(
        token,
        currentPassword,
        newPassword
      );
      setCurrentPassword("");
      setNewPassword("");
      setPwMsgTone(result.emailSent ? "success" : "warning");
      setPwMsg(result.message);
    } catch (err) {
      setPwErr(
        err instanceof ApiError ? err.message : "Failed to update password."
      );
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{user.fullName}</h1>
          <p className="text-sm text-slate-500">
            {user.email} •{" "}
            <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
              {user.role}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-4">
          <Link
            href="/funds"
            className="text-right transition-opacity hover:opacity-80"
          >
            <div className="text-xs text-slate-500">Virtual Cash Balance →</div>
            <div className="font-mono text-lg font-bold text-emerald-700">
              {formatPKR(account?.balance ?? 0)}
            </div>
          </Link>
          <button
            type="button"
            onClick={logout}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Sign Out
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Account Details
          </h2>

          {profileMsg && (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {profileMsg}
            </p>
          )}
          {profileErr && (
            <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {profileErr}
            </p>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Full Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Email Address
            </label>
            <input
              type="email"
              readOnly
              value={user.email}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {savingProfile ? "Saving..." : "Save Profile"}
          </button>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Change Password
          </h2>
          <p className="text-xs text-slate-500">
            For security, we will email you a confirmation link. Your password
            changes only after you open that link.
          </p>

          {pwMsg && (
            <p
              className={`rounded-md px-3 py-2 text-xs ${
                pwMsgTone === "warning"
                  ? "bg-amber-50 text-amber-800"
                  : "bg-emerald-50 text-emerald-700"
              }`}
            >
              {pwMsg}
            </p>
          )}
          {pwErr && (
            <p className="rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {pwErr}
            </p>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              New Password
            </label>
            <input
              type="password"
              required
              autoComplete="new-password"
              aria-describedby="password-requirements"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
            <PasswordRequirements password={newPassword} />
          </div>

          <button
            type="submit"
            disabled={savingPw}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {savingPw ? "Updating..." : "Update Password"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user, account, token, isLoading, updateProfile, logout } = useAuth();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-slate-500">
        Loading your profile...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14 text-center">
        <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-xs">
          <h1 className="text-lg font-bold text-slate-900">
            Sign in to view your profile
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Manage your trader account details, password, and Rs. 1,000,000
            virtual wallet.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/login"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Up
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ProfileDetailsForm
      key={user.id}
      user={user}
      account={account}
      token={token}
      updateProfile={updateProfile}
      logout={logout}
    />
  );
}
