"use client";

import { formatPKR } from "@/data/mockDashboard";
import type { AdminUserItem, AdminUsersResponse } from "@/types/admin";
import type { UserRole } from "@/types/auth";
import { SectionBanner, type SectionMessage } from "./SectionBanner";

interface AdminUsersTabProps {
  currentUserId: string;
  usersData: AdminUsersResponse | null;
  loadingUsers: boolean;
  message: SectionMessage;
  userSearch: string;
  userRoleFilter: "" | UserRole;
  usersPage: number;
  isBusy: boolean;
  busyKey: string | null;
  onRetry: () => void;
  onUserSearchChange: (value: string) => void;
  onUserRoleFilterChange: (role: "" | UserRole) => void;
  onPageChange: (nextPage: number) => void;
  onUpdateUser: (
    target: AdminUserItem,
    patch: { isActive?: boolean; role?: UserRole }
  ) => void;
}

export function AdminUsersTab({
  currentUserId,
  usersData,
  loadingUsers,
  message,
  userSearch,
  userRoleFilter,
  usersPage,
  isBusy,
  busyKey,
  onRetry,
  onUserSearchChange,
  onUserRoleFilterChange,
  onPageChange,
  onUpdateUser,
}: AdminUsersTabProps) {
  return (
    <div
      role="tabpanel"
      id="admin-panel-users"
      aria-labelledby="admin-tab-users"
      className="space-y-4"
    >
      <SectionBanner
        error={message.error}
        success={message.success}
        loadingLabel={
          loadingUsers
            ? usersData
              ? "Refreshing users..."
              : "Loading users..."
            : null
        }
        onRetry={onRetry}
      />
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-900">
            Platform Users ({usersData ? usersData.pagination.total : "—"})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              aria-label="Search users by name or email"
              placeholder="Search name or email..."
              value={userSearch}
              onChange={(e) => onUserSearchChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none sm:w-56"
            />
            <select
              aria-label="Filter users by role"
              value={userRoleFilter}
              onChange={(e) =>
                onUserRoleFilterChange(e.target.value as "" | UserRole)
              }
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            >
              <option value="">All Roles</option>
              <option value="TRADER">TRADER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[820px] divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold text-slate-500">
              <tr>
                <th className="px-3 py-2.5">User</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Virtual Balance</th>
                <th className="px-3 py-2.5 text-right">Orders / Trades</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(usersData?.users ?? []).map((u) => {
                const isSelf = u.id === currentUserId;
                const rowBusy = busyKey === `user-${u.id}`;
                return (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">
                        {u.fullName} {isSelf ? "(You)" : ""}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {u.email}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          u.role === "ADMIN"
                            ? "bg-purple-50 text-purple-700"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          u.isActive
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {u.isActive ? "Active" : "Suspended"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                      {formatPKR(u.balance)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-600">
                      {u.ordersCount} / {u.tradesCount}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          onClick={() =>
                            onUpdateUser(u, {
                              role: u.role === "ADMIN" ? "TRADER" : "ADMIN",
                            })
                          }
                          className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                        >
                          {rowBusy
                            ? "Updating..."
                            : u.role === "ADMIN"
                              ? "Make Trader"
                              : "Make Admin"}
                        </button>
                        <button
                          type="button"
                          disabled={isSelf || isBusy}
                          onClick={() =>
                            onUpdateUser(u, { isActive: !u.isActive })
                          }
                          className={`rounded border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                            u.isActive
                              ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          {rowBusy
                            ? "Updating..."
                            : u.isActive
                              ? "Suspend"
                              : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {usersData && usersData.pagination.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {usersData.pagination.page} of{" "}
              {usersData.pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={usersPage <= 1 || loadingUsers}
                onClick={() => onPageChange(Math.max(1, usersPage - 1))}
                className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={
                  usersPage >= usersData.pagination.totalPages || loadingUsers
                }
                onClick={() => onPageChange(usersPage + 1)}
                className="rounded border border-slate-200 px-3 py-1 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
