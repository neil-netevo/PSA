import { useState, useEffect } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function BookingStepAccessories({ data, settings, onComplete, onBack }) {
  const [defaultList, setDefaultList] = useState(settings?.accessories_list || []);
  const [selected, setSelected] = useState(
    (data.accessories || []).filter(a => (settings?.accessories_list || []).includes(a))
  );
  const [custom, setCustom] = useState(
    (data.accessories || []).filter(a => !(settings?.accessories_list || []).includes(a))
  );

  // Re-sync when settings arrive asynchronously
  useEffect(() => {
    if (settings?.accessories_list?.length) setDefaultList(settings.accessories_list);
  }, [settings]);
  const [customInput, setCustomInput] = useState('');

  const toggleItem = (item) => {
    setSelected(prev => prev.includes(item) ? prev.filter(a => a !== item) : [...prev, item]);
  };

  const addCustom = () => {
    const val = customInput.trim();
    if (!val || custom.includes(val)) return;
    setCustom(prev => [...prev, val]);
    setCustomInput('');
  };

  const removeCustom = (item) => setCustom(prev => prev.filter(a => a !== item));

  const handleSubmit = () => {
    onComplete({ accessories: [...selected, ...custom] });
  };

  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">Items Left With Us</h2>
      <p className="text-slate-500 mb-6 text-lg">What items are you leaving with your device?</p>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
        {defaultList.map(item => (
          <button key={item} type="button" onClick={() => toggleItem(item)}
            className={`py-5 px-4 rounded-2xl border-2 text-base font-semibold transition-all ${
              selected.includes(item)
                ? 'border-green-500 bg-green-50 text-green-700'
                : 'border-slate-200 text-slate-600 hover:border-slate-300 bg-slate-50'
            }`}>
            {selected.includes(item) ? '✓ ' : ''}{item}
          </button>
        ))}
      </div>

      {/* Custom items */}
      <div className="border-t border-slate-100 pt-4">
        <label className="text-sm font-semibold text-slate-600 mb-3 block">Other Items</label>
        <div className="flex gap-2 mb-3">
          <Input
            value={customInput}
            onChange={e => setCustomInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addCustom()}
            placeholder="e.g. External Hard Drive, Headset..."
            className="h-12 text-base rounded-xl border-2"
          />
          <Button type="button" onClick={addCustom} variant="outline" className="h-12 px-4 rounded-xl border-2">
            <Plus className="h-5 w-5" />
          </Button>
        </div>
        {custom.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {custom.map(item => (
              <span key={item} className="flex items-center gap-1.5 bg-blue-50 border border-blue-200 text-blue-700 px-3 py-1.5 rounded-full text-sm font-medium">
                {item}
                <button onClick={() => removeCustom(item)} className="text-blue-400 hover:text-blue-600"><X className="h-3.5 w-3.5" /></button>
              </span>
            ))}
          </div>
        )}
      </div>

      {selected.length === 0 && custom.length === 0 && (
        <p className="text-center text-slate-400 py-4">No items? That's fine!</p>
      )}

      <div className="flex gap-3 mt-6">
        <Button variant="outline" onClick={onBack} className="h-14 px-6 text-lg rounded-2xl">← Back</Button>
        <Button onClick={handleSubmit} className="flex-1 h-14 text-xl rounded-2xl font-bold bg-blue-600 hover:bg-blue-700">
          Next: Priority & T&Cs →
        </Button>
      </div>
    </div>
  );
}