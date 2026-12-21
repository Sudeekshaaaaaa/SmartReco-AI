import { useEffect, useState } from "react";
import {
  getPaginatedUsers,
  updateUserRole,
  updateUserStatus,
} from "../services/userService";
import type { ManagedUser, UserData } from "../types";

interface UserManagementProps {
  currentUser: UserData;
}

export function UserManagement({ currentUser }: UserManagementProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "customer" | "admin">(
    "all"
  );
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await getPaginatedUsers({
          search: searchTerm,
          role: roleFilter,
          is_active:
            statusFilter === "all" ? undefined : statusFilter === "active",
          page,
          page_size: 10,
        });
        if (cancelled) return;
        setUsers(data.items);
        setTotalUsers(data.total);
        setTotalPages(data.total_pages);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load users."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [searchTerm, roleFilter, statusFilter, page]);

  const handleStatusChange = async (userId: number, isActive: boolean) => {
    setError("");
    setActionMessage("");
    try {
      const data = await updateUserStatus(userId, isActive);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, is_active: isActive } : u))
      );
      setActionMessage(data.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update user status."
      );
    }
  };

  const handleRoleChange = async (userId: number, role: string) => {
    setError("");
    setActionMessage("");
    try {
      const data = await updateUserRole(userId, role);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role } : u))
      );
      setActionMessage(data.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update user role."
      );
    }
  };

  return (
    <section className="catalogue-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">ACCESS CONTROL</span>
          <h2>User Management</h2>
          <p>Manage registered users, account status, and access roles.</p>
        </div>
        <span className="product-count">{totalUsers} Users</span>
      </div>

      <div className="catalogue-controls catalogue-controls-extended">
        <input
          type="search"
          placeholder="Search users by name or email..."
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setPage(1);
          }}
          aria-label="Search users"
        />

        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value as "all" | "customer" | "admin");
            setPage(1);
          }}
          aria-label="Filter by role"
        >
          <option value="all">All roles</option>
          <option value="customer">Customers</option>
          <option value="admin">Admins</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as "all" | "active" | "inactive");
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="all">All statuses</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>
      </div>

      {loading && <p className="muted-info">Loading users...</p>}
      {error && <div className="form-message">{error}</div>}
      {actionMessage && (
        <div className="success-banner">{actionMessage}</div>
      )}

      {!loading && !error && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((managedUser) => {
                const isSelf = managedUser.id === currentUser.id;
                return (
                  <tr key={managedUser.id}>
                    <td>#{managedUser.id}</td>
                    <td>{managedUser.full_name}</td>
                    <td>{managedUser.email}</td>
                    <td>
                      <select
                        value={managedUser.role}
                        onChange={(e) =>
                          handleRoleChange(managedUser.id, e.target.value)
                        }
                        disabled={isSelf}
                      >
                        <option value="customer">Customer</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td>
                      <span
                        className={`status-pill ${
                          managedUser.is_active ? "active" : "inactive"
                        }`}
                      >
                        {managedUser.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      {managedUser.created_at
                        ? new Date(managedUser.created_at).toLocaleDateString()
                        : "N/A"}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={
                          managedUser.is_active
                            ? "product-delete-button"
                            : "product-edit-button"
                        }
                        onClick={() =>
                          handleStatusChange(
                            managedUser.id,
                            !managedUser.is_active
                          )
                        }
                        disabled={isSelf}
                      >
                        {managedUser.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {users.length === 0 && (
            <p className="muted-info">No registered users found.</p>
          )}

          {totalPages > 1 && (
            <div className="pagination-bar">
              <button
                type="button"
                className="product-cancel-button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="product-cancel-button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
