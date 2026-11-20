import { useState, useEffect } from 'react';
import { CheckCircle2, Edit2, Lock, ChevronDown, ChevronUp, Eye, EyeOff, Plus, X } from 'lucide-react';
import PhotoLightbox from '@/components/shared/PhotoLightbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const CONDITION_OPTIONS = ['Excellent', 'Good', 'Fair', 'Damaged', 'Faulty'];
const PRIORITY_OPTIONS = ['Normal', 'High', 'Urgent'];
const DEFAULT_DAMAGE_ITEMS = ['Screen Cracked', 'Body Damage', 'Liquid Damage', 'Keys Missing', 'Battery Issue', 'Charger Port Damage', 'Speaker Issue', 'Camera Issue', 'Button Damage', 'Hinge Damage'];
const DEFAULT_ACCESSORIES = ['Bag', 'Mouse', 'Charger', 'Keyboard', 'Power Cable', 'Headphones', 'Remote', 'Case', 'Stylus', 'Stand'];

function DeviceSectionContent({ booking }) {
  const [showPw, setShowPw] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  return (
    <div className="space-y-1 text-sm">
      <div className="flex gap-2 flex-wrap">
        {booking.asset_name && <span className="font-semibold text-foreground">{booking.asset_name}</span>}
        {booking.asset_make && <span className="text-muted-foreground">{booking.asset_make}</span>}
        {booking.asset_model && <span className="text-muted-foreground">{booking.asset_model}</span>}
      </div>
      {booking.asset_serial && <p className="font-mono text-xs text-muted-foreground">S/N: {booking.asset_serial}</p>}
      {booking.asset_condition && <span className="inline-block px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700">{booking.asset_condition}</span>}
      {(booking.damage_items || []).length > 0 && (
        <div className="flex gap-1 flex-wrap mt-1">
          {booking.damage_items.map(d => <span key={d} className="px-2 py-0.5 rounded text-xs bg-red-50 text-red-700 border border-red-200">{d}</span>)}
        </div>
      )}
      {booking.damage_notes && <p className="text-muted-foreground italic">{booking.damage_notes}</p>}
      {booking.device_password && (
        <div className="flex items-center gap-2 mt-2 p-2 bg-amber-50 border border-amber-200 rounded-lg">
          <span className="text-xs font-semibold text-amber-700">🔐 Password:</span>
          <span className="font-mono text-sm text-amber-900">{showPw ? booking.device_password : '••••••••'}</span>
          <button type="button" onClick={() => setShowPw(v => !v)} className="text-amber-500 hover:text-amber-700 ml-1">
            {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}
      {(booking.damage_photos || []).length > 0 && (
        <div className="flex gap-2 flex-wrap mt-2">
          {booking.damage_photos.map((url, i) => (
            <img key={i} src={url} onClick={() => setLightboxIndex(i)}
              className="h-16 w-16 object-cover rounded-lg border cursor-zoom-in hover:opacity-90 transition-opacity" />
          ))}
        </div>
      )}
      {lightboxIndex !== null && (
        <PhotoLightbox photos={booking.damage_photos} initialIndex={lightboxIndex} onClose={() => setLightboxIndex(null)} />
      )}
    </div>
  );
}

function SectionContent({ section, booking }) {
  switch (section.id) {
    case 'problem':
      return (
        <div>
          <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap">{booking.problem_description || <span className="text-muted-foreground italic">No description</span>}</p>
        </div>
      );
    case 'device':
      return <DeviceSectionContent booking={booking} />;
    case 'accessories':
      return (
        <div className="flex flex-wrap gap-1.5">
          {(booking.accessories || []).length > 0
            ? booking.accessories.map(a => <span key={a} className="px-3 py-1 rounded-full text-sm bg-slate-100 text-slate-700">{a}</span>)
            : <span className="text-muted-foreground text-sm italic">No accessories</span>}
        </div>
      );
    case 'customer':
      return (
        <div className="text-sm space-y-0.5">
          <p className="font-semibold">{booking.customer_name}</p>
          <p className="text-muted-foreground">{booking.customer_phone}</p>
          {booking.customer_mobile && <p className="text-muted-foreground">{booking.customer_mobile}</p>}
          {booking.customer_email && <p className="text-muted-foreground">{booking.customer_email}</p>}
          {booking.is_new_customer && <span className="text-xs text-blue-600 font-medium">New Customer</span>}
        </div>
      );
    case 'priority':
      return (
        <div className="flex items-center gap-3">
          <span className={`px-3 py-1 rounded-full text-sm font-bold ${
            booking.priority === 'Urgent' ? 'bg-red-100 text-red-700' :
            booking.priority === 'High' ? 'bg-orange-100 text-orange-700' :
            'bg-green-100 text-green-700'
          }`}>{booking.priority || 'Normal'}</span>
          {(booking.priority_extra_charge || 0) > 0 && (
            <span className="text-sm text-red-600 font-semibold">+£{booking.priority_extra_charge} charge</span>
          )}
          <span className="text-sm text-muted-foreground">T&Cs: {booking.tc_accepted ? '✓ Accepted' : '✗ Pending'}</span>
          <span className="text-sm text-muted-foreground">Remote support: {booking.install_essentials === false ? 'Declined' : '✓ Install'}</span>
        </div>
      );
    default:
      return null;
  }
}

function SectionEditForm({ section, booking, bookingSettings, onSave, onCancel }) {
  const [form, setForm] = useState({ ...booking });
  const [amendment, setAmendment] = useState('');
  const [customInput, setCustomInput] = useState('');

  const accessoriesList = bookingSettings?.accessories_list || DEFAULT_ACCESSORIES;
  const damageItemsList = bookingSettings?.damage_items_list || DEFAULT_DAMAGE_ITEMS;

  const [selectedAccessories, setSelectedAccessories] = useState([]);
  const [customAccessories, setCustomAccessories] = useState([]);

  useEffect(() => {
    setSelectedAccessories((booking.accessories || []).filter(a => accessoriesList.includes(a)));
    setCustomAccessories((booking.accessories || []).filter(a => !accessoriesList.includes(a)));
  }, [accessoriesList]);

  const toggleAccessory = (item) => {
    setSelectedAccessories(prev => prev.includes(item) ? prev.filter(a => a !== item) : [...prev, item]);
  };

  const addCustomAccessory = () => {
    const val = customInput.trim();
    if (!val || customAccessories.includes(val)) return;
    setCustomAccessories(prev => [...prev, val]);
    setCustomInput('');
  };

  const toggleDamageItem = (item) => {
    const current = form.damage_items || [];
    setForm(f => ({ ...f, damage_items: current.includes(item) ? current.filter(d => d !== item) : [...current, item] }));
  };

  const handleSave = () => {
    const toSave = {};

    if (section.id === 'problem') {
      const existing = booking.problem_description || '';
      const newText = amendment.trim();
      toSave.problem_description = newText
        ? `${existing}${existing ? '\n\n[Amendment]: ' : ''}${newText}`
        : existing;
    }

    if (section.id === 'device') {
      ['asset_name', 'asset_type', 'asset_make', 'asset_model', 'asset_serial', 'asset_condition', 'device_password'].forEach(k => { toSave[k] = form[k]; });
      toSave.damage_items = form.damage_items || [];
      const existingNotes = booking.damage_notes || '';
      const newNotes = amendment.trim();
      toSave.damage_notes = newNotes
        ? `${existingNotes}${existingNotes ? '\n\n[Amendment]: ' : ''}${newNotes}`
        : existingNotes;
    }

    if (section.id === 'accessories') {
      toSave.accessories = [...selectedAccessories, ...customAccessories];
    }

    if (section.id === 'customer') {
      ['customer_name', 'customer_phone', 'customer_mobile', 'customer_email', 'customer_address'].forEach(k => { toSave[k] = form[k]; });
    }

    if (section.id === 'priority') {
      toSave.priority = form.priority;
      toSave.priority_extra_charge = form.priority === 'Urgent' ? (form.priority_extra_charge || 30) : 0;
    }

    onSave(toSave);
  };

  return (
    <div className="space-y-3 pt-2">

      {/* Problem — append-only */}
      {section.id === 'problem' && (
        <>
          {booking.problem_description && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Existing Description (read-only)</label>
              <div className="w-full border border-amber-200 bg-amber-50 rounded-xl p-3 text-sm text-amber-900 whitespace-pre-wrap">
                {booking.problem_description}
              </div>
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">
              {booking.problem_description ? 'Add Amendment / Additional Notes' : 'Problem Description'}
            </label>
            <textarea
              value={amendment}
              onChange={e => setAmendment(e.target.value)}
              className="w-full border-2 border-input rounded-xl p-3 text-sm resize-none min-h-[100px] bg-background"
              rows={4}
              placeholder="Add additional notes or corrections..."
            />
          </div>
        </>
      )}

      {/* Device */}
      {section.id === 'device' && (
        <div className="grid grid-cols-2 gap-2">
          {[['asset_name','Device Name'],['asset_make','Make'],['asset_model','Model'],['asset_serial','Serial #']].map(([k, label]) => (
            <div key={k} className={k === 'asset_name' ? 'col-span-2' : ''}>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{label}</label>
              <Input value={form[k] || ''} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className="h-9" />
            </div>
          ))}

          <div className="col-span-2">
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Condition</label>
            <div className="flex gap-1.5 flex-wrap">
              {CONDITION_OPTIONS.map(c => (
                <button key={c} type="button" onClick={() => setForm(f => ({ ...f, asset_condition: c }))}
                  className={`px-3 py-1.5 rounded-lg border text-sm font-medium ${form.asset_condition === c ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-input text-muted-foreground'}`}>
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-2">
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Damage Items</label>
            <div className="flex gap-1.5 flex-wrap">
              {damageItemsList.map(d => (
                <button key={d} type="button" onClick={() => toggleDamageItem(d)}
                  className={`px-3 py-1.5 rounded-lg border text-sm font-medium ${(form.damage_items || []).includes(d) ? 'border-red-500 bg-red-50 text-red-700' : 'border-input text-muted-foreground'}`}>
                  {(form.damage_items || []).includes(d) ? '✓ ' : ''}{d}
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-2">
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Damage Notes</label>
            {booking.damage_notes && (
              <div className="w-full border border-amber-200 bg-amber-50 rounded-xl p-3 text-sm text-amber-900 whitespace-pre-wrap mb-2">
                {booking.damage_notes}
              </div>
            )}
            <label className="text-xs font-medium text-muted-foreground mb-1 block">
              {booking.damage_notes ? 'Add Amendment to Damage Notes' : 'Damage Notes'}
            </label>
            <textarea
              value={amendment}
              onChange={e => setAmendment(e.target.value)}
              className="w-full border-2 border-input rounded-xl p-3 text-sm resize-none min-h-[60px] bg-background"
              rows={2}
              placeholder="Add additional damage notes..."
            />
          </div>

          <div className="col-span-2">
            <label className="text-xs font-medium text-muted-foreground mb-1 block">🔐 Device Password / PIN</label>
            <Input value={form.device_password || ''} onChange={e => setForm(f => ({ ...f, device_password: e.target.value }))} className="h-9 font-mono" placeholder="Optional" />
          </div>
        </div>
      )}

      {/* Accessories — chip select + custom */}
      {section.id === 'accessories' && (
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">Select Items</label>
            <div className="flex gap-2 flex-wrap">
              {accessoriesList.map(item => (
                <button key={item} type="button" onClick={() => toggleAccessory(item)}
                  className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors ${selectedAccessories.includes(item) ? 'border-green-500 bg-green-50 text-green-700' : 'border-input text-muted-foreground hover:border-slate-400'}`}>
                  {selectedAccessories.includes(item) ? '✓ ' : ''}{item}
                </button>
              ))}
            </div>
          </div>
          {customAccessories.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {customAccessories.map(item => (
                <span key={item} className="flex items-center gap-1.5 bg-blue-50 border border-blue-200 text-blue-700 px-3 py-1.5 rounded-full text-sm font-medium">
                  {item}
                  <button onClick={() => setCustomAccessories(prev => prev.filter(a => a !== item))} className="text-blue-400 hover:text-blue-600">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <Input
              value={customInput}
              onChange={e => setCustomInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addCustomAccessory()}
              placeholder="Add custom item (e.g. Bag, Mouse)..."
              className="h-9"
            />
            <Button type="button" onClick={addCustomAccessory} variant="outline" className="h-9 px-3">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Customer */}
      {section.id === 'customer' && (
        <div className="grid grid-cols-2 gap-2">
          {[['customer_name','Name'],['customer_phone','Phone'],['customer_mobile','Mobile'],['customer_email','Email'],['customer_address','Address']].map(([k, label]) => (
            <div key={k} className={k === 'customer_address' ? 'col-span-2' : ''}>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{label}</label>
              <Input value={form[k] || ''} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className="h-9" />
            </div>
          ))}
        </div>
      )}

      {/* Priority */}
      {section.id === 'priority' && (
        <div className="flex gap-2">
          {PRIORITY_OPTIONS.map(p => (
            <button key={p} type="button" onClick={() => setForm(f => ({ ...f, priority: p }))}
              className={`flex-1 py-2 px-3 rounded-xl border-2 text-sm font-semibold ${form.priority === p ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-input text-muted-foreground'}`}>
              {p}
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2 pt-1">
        <Button size="sm" onClick={handleSave} className="bg-blue-600 hover:bg-blue-700">Save Changes</Button>
        <Button size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export default function BookingApprovalSection({ section, booking, bookingSettings, isApproved, isEditing, isLocked, onApprove, onEdit, onCancelEdit, onSaveEdit }) {
  const [open, setOpen] = useState(true);

  return (
    <div className={`border-2 rounded-2xl overflow-hidden transition-all ${isApproved ? 'border-green-300' : 'border-slate-200'}`}>
      <div className={`flex items-center gap-3 px-4 py-3 cursor-pointer ${isApproved ? 'bg-green-50' : 'bg-card'}`} onClick={() => setOpen(v => !v)}>
        <span className="text-xl">{section.emoji}</span>
        <span className="font-semibold text-foreground">{section.label}</span>
        {isApproved && <CheckCircle2 className="h-5 w-5 text-green-500 ml-1" />}
        {isLocked && <Lock className="h-4 w-4 text-muted-foreground ml-1" />}
        <div className="ml-auto flex items-center gap-2">
          {!isLocked && !isApproved && (
            <Button size="sm" onClick={e => { e.stopPropagation(); onApprove(); }} className="h-8 bg-green-600 hover:bg-green-700 text-xs px-3">
              ✓ Approve
            </Button>
          )}
          {!isLocked && (
            <Button size="sm" variant="ghost" onClick={e => { e.stopPropagation(); isEditing ? onCancelEdit() : onEdit(); }} className="h-8 px-2">
              <Edit2 className="h-3.5 w-3.5" />
            </Button>
          )}
          {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        </div>
      </div>

      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-slate-100">
          {isEditing
            ? <SectionEditForm section={section} booking={booking} bookingSettings={bookingSettings} onSave={onSaveEdit} onCancel={onCancelEdit} />
            : <SectionContent section={section} booking={booking} />
          }
        </div>
      )}
    </div>
  );
}