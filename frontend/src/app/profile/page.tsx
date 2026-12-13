"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { formatPKR } from "@/data/mockDashboard";
import { ApiError } from "@/lib/api";
import { AccountSummary, AuthUser } from "@/types/auth";

function ProfileDetailsForm({
  user,
  account,
  updateProfile,
  logout,
}: {
  user: AuthUser;
  account: AccountSummary | null;
  updateProfile: (payload: { fullName: string }) => Promise<void>;
  logout: () => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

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

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-3 py-6 sm:px-4 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="min-w-0">
          <h1 className="break-words text-xl font-bold text-slate-900">
            {user.fullName}
          </h1>
          <p className="break-words text-sm text-slate-500">
            {user.email} •{" "}
            <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
              {user.role}
            </span>
          </p>
        </div>

        <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end sm:gap-5">
          <Link
            href="/funds"
            className="min-w-0 transition-opacity hover:opacity-80"
          >
            <div className="text-xs text-slate-500">Virtual Cash Balance</div>
            <div className="whitespace-nowrap font-mono text-lg font-bold text-emerald-700">
              {formatPKR(account?.balance ?? 0)}
            </div>
          </Link>
          <button
            type="button"
            onClick={logout}
            className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Sign Out
          </button>
        </div>
      </div>

      <div className="max-w-xl">
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6"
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
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user, account, isLoading, updateProfile, logout } = useAuth();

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
            Manage your trader account details and Rs. 1,000,000 virtual wallet.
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
      updateProfile={updateProfile}
      logout={logout}
    />
  );
}
