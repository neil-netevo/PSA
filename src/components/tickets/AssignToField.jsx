import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";

export default function AssignToField({ value, onChange }) {
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    base44.auth.me().then(setCurrentUser).catch(() => {});
    base44.functions.invoke("getUsers", {})
      .then(res => setUsers(res.data?.users || []))
      .catch(() => {});
  }, []);

  const capitalize = (str) => str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : "";
  const getDisplayName = (u) => {
    const name = u.full_name || u.email || "";
    return name.split(" ").map(capitalize).join(" ");
  };
  const myDisplayName = currentUser ? getDisplayName(currentUser) : null;

  return (
    <div className="flex gap-1.5">
      <select
        value={value || ""}
        onChange={e => onChange(e.target.value)}
        className="flex-1 rounded-md bg-background border border-input text-foreground text-sm px-2.5 py-1.5 h-8 focus:outline-none focus:ring-1 focus:ring-ring"
      >
        <option value="">— None —</option>
        {users.map(u => (
          <option key={u.id} value={getDisplayName(u)}>
            {getDisplayName(u)}
          </option>
        ))}
      </select>
      {myDisplayName && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 text-xs whitespace-nowrap px-2 flex-shrink-0"
          onClick={() => onChange(myDisplayName)}
        >
          Assign to Me
        </Button>
      )}
    </div>
  );
}