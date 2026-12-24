import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { setDisabled } from "./actions";
import { CreateUserForm, ResetPasswordButton } from "./UserForms";
import { AdminTabs } from "../AdminTabs";

export const dynamic = "force-dynamic";

const fmt = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace("T", " ") : "-");

export default async function UsersPage() {
  const me = await requireAdmin();
  const users = await db.presenter.findMany({ orderBy: { username: "asc" } });

  return (
    <>
      <h1>Users</h1>
      <AdminTabs current="users" />
      <div className="card">
        <h2>Add a user</h2>
        <CreateUserForm />
      </div>
      <div className="card">
        <table>
          <thead>
            <tr>
              <th>Username</th>
              <th>Role</th>
              <th>Status</th>
              <th>Last sign-in</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} data-testid="user-row">
                <td>{u.username}</td>
                <td>{u.isAdmin ? "Admin" : "Presenter"}</td>
                <td>
                  {u.disabledAt
                    ? "Disabled"
                    : u.lockedUntil && u.lockedUntil > new Date()
                      ? "Locked"
                      : u.mustChangePassword
                        ? "Must change password"
                        : "Active"}
                </td>
                <td>{fmt(u.lastLoginAt)}</td>
                <td style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <ResetPasswordButton id={u.id} />
                  {u.id !== me.id && (
                    <form action={setDisabled}>
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="disable" value={u.disabledAt ? "0" : "1"} />
                      <button className="secondary" type="submit">
                        {u.disabledAt ? "Enable" : "Disable"}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
