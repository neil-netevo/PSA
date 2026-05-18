import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Lock, Eye, EyeOff, Copy, Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import SecureCredentialFormModal from "@/components/vault/SecureCredentialFormModal";

export default function VaultPanel({ clientId, ticketId, embedded = false }) {
  const [credentials, setCredentials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showPassword, setShowPassword] = useState({});
  const [showForm, setShowForm] = useState(false);
  const [editingCred, setEditingCred] = useState(null);

  useEffect(() => {
    load();
  }, [clientId, ticketId]);

  const load = async () => {
    setLoading(true);
    try {
      const creds = [];
      const seen = new Set();
      
      // Load credentials linked to ticket
      if (ticketId) {
        const ticketCreds = await base44.entities.SecureCredential.filter({ ticket_id: ticketId });
        ticketCreds.forEach(c => { creds.push(c); seen.add(c.id); });
      }
      
      // Load credentials linked to client (that aren't already loaded)
      if (clientId) {
        const clientCreds = await base44.entities.SecureCredential.filter({ client_id: clientId });
        clientCreds.forEach(c => { if (!seen.has(c.id)) creds.push(c); });
      }
      
      setCredentials(creds);
    } catch (err) {
      console.error("Vault load error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm("Delete this credential?")) {
      await base44.entities.SecureCredential.delete(id);
      load();
    }
  };

  const handleOpenForm = (cred = null) => {
    setEditingCred(cred);
    setShowForm(true);
  };

  const toggleShowPassword = (id) => {
    setShowPassword(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
  };

  if (loading) return <div className="text-xs text-muted-foreground">Loading vault...</div>;

  const content = (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <Lock className="h-4 w-4 text-amber-600" />
          Vault ({credentials.length})
        </h4>
        <Button size="sm" variant="outline" onClick={() => handleOpenForm()} className="h-7 text-xs">
          <Plus className="h-3 w-3 mr-1" /> Add
        </Button>
      </div>

      {credentials.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No credentials stored</p>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {credentials.map(cred => (
            <div key={cred.id} className="bg-muted rounded-lg p-2.5 border border-border">
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-foreground truncate">{cred.name}</p>
                  <p className="text-xs text-muted-foreground">{cred.credential_type}</p>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 text-muted-foreground hover:text-foreground"
                    onClick={() => handleOpenForm(cred)}
                    title="Edit"
                  >
                    <Eye className="h-3 w-3" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 text-muted-foreground hover:text-red-500"
                    onClick={() => handleDelete(cred.id)}
                    title="Delete"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>

              {cred.username && (
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <span className="text-muted-foreground">User:</span>
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-foreground truncate max-w-xs">{cred.username}</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-4 w-4 p-0"
                      onClick={() => copyToClipboard(cred.username)}
                      title="Copy"
                    >
                      <Copy className="h-2.5 w-2.5" />
                    </Button>
                  </div>
                </div>
              )}

              {cred.encrypted_password && (
                <div className="flex items-center justify-between gap-2 text-xs mb-1">
                  <span className="text-muted-foreground">Pass:</span>
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-foreground">
                      {showPassword[cred.id] ? cred.encrypted_password : "••••••••"}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-4 w-4 p-0"
                      onClick={() => toggleShowPassword(cred.id)}
                      title={showPassword[cred.id] ? "Hide" : "Show"}
                    >
                      {showPassword[cred.id] ? (
                        <EyeOff className="h-2.5 w-2.5" />
                      ) : (
                        <Eye className="h-2.5 w-2.5" />
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-4 w-4 p-0"
                      onClick={() => copyToClipboard(cred.encrypted_password)}
                      title="Copy"
                    >
                      <Copy className="h-2.5 w-2.5" />
                    </Button>
                  </div>
                </div>
              )}

              {cred.url && (
                <p className="text-xs text-muted-foreground truncate">
                  <span className="text-muted-foreground">URL: </span>
                  <a href={cred.url} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline truncate">
                    {cred.url}
                  </a>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <SecureCredentialFormModal
          credential={editingCred}
          clientId={clientId}
          ticketId={ticketId}
          onClose={() => { setShowForm(false); setEditingCred(null); }}
          onSave={() => { setShowForm(false); setEditingCred(null); load(); }}
        />
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="bg-card border border-border rounded-lg p-3">
      {content}
    </div>
  );
}