import UserAdmin from "@/components/settings/UserAdmin";
import { Users } from "lucide-react";

export default function UserManagement() {
  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Users className="h-7 w-7 text-blue-500" />
        <div>
          <h1 className="text-2xl font-bold text-foreground">User Management</h1>
          <p className="text-sm text-muted-foreground">Manage team access, roles and module permissions.</p>
        </div>
      </div>
      <UserAdmin />
    </div>
  );
}