import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X } from "lucide-react";

export default function ClientContactFormModal({ contact, clientId, onClose, onSave }) {
  const [formData, setFormData] = useState({
    first_name: "",
    last_name: "",
    job_title: "",
    email: "",
    phone: "",
    mobile: "",
    is_primary: false,
    notes: "",
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (contact?.id) {
      setFormData({
        first_name: contact.first_name || "",
        last_name: contact.last_name || "",
        job_title: contact.job_title || "",
        email: contact.email || "",
        phone: contact.phone || "",
        mobile: contact.mobile || "",
        is_primary: contact.is_primary || false,
        notes: contact.notes || "",
      });
    }
  }, [contact]);

  const handleSave = async () => {
    setLoading(true);
    try {
      if (contact?.id) {
        await base44.entities.ClientContact.update(contact.id, formData);
      } else {
        await base44.entities.ClientContact.create({
          client_id: clientId,
          ...formData,
        });
      }
      onSave();
    } catch (err) {
      alert("Error saving contact: " + err.message);
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-xl shadow-lg w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-border sticky top-0 bg-card">
          <h2 className="font-semibold text-foreground">{contact?.id ? "Edit Contact" : "Add Contact"}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} className="h-7 w-7">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground font-medium mb-1 block">First Name *</label>
              <Input
                value={formData.first_name}
                onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                placeholder="First name"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground font-medium mb-1 block">Last Name</label>
              <Input
                value={formData.last_name}
                onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                placeholder="Last name"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground font-medium mb-1 block">Job Title</label>
            <Input
              value={formData.job_title}
              onChange={(e) => setFormData({ ...formData, job_title: e.target.value })}
              placeholder="Job title"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground font-medium mb-1 block">Email</label>
            <Input
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder="Email address"
              type="email"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground font-medium mb-1 block">Phone</label>
              <Input
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="Phone"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground font-medium mb-1 block">Mobile</label>
              <Input
                value={formData.mobile}
                onChange={(e) => setFormData({ ...formData, mobile: e.target.value })}
                placeholder="Mobile"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground font-medium mb-1 block">Notes</label>
            <textarea
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Notes about this contact"
              className="w-full border border-input rounded-md px-3 py-2 text-sm bg-background text-foreground"
              rows={3}
            />
          </div>
          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="primary"
              checked={formData.is_primary}
              onChange={(e) => setFormData({ ...formData, is_primary: e.target.checked })}
              className="w-4 h-4"
            />
            <label htmlFor="primary" className="text-xs text-muted-foreground cursor-pointer">
              Primary contact
            </label>
          </div>
        </div>
        <div className="border-t border-border p-4 flex gap-2 justify-end bg-muted/50">
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={loading || !formData.first_name}>
            {loading ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}