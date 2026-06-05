import { useState } from 'react';
import { Search, User, CheckCircle2, Mic } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';
import AudioRecorder from './AudioRecorder';

export default function BookingStepCustomer({ data, settings, onComplete, onBack }) {
  const [searchQuery, setSearchQuery] = useState(data.customer_phone || '');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [selectedClient, setSelectedClient] = useState(null);
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState(data.customer_name || '');
  const [phone, setPhone] = useState(data.customer_phone || '');
  const [email, setEmail] = useState(data.customer_email || '');
  const [address, setAddress] = useState(data.customer_address || '');
  const transcribeEnabled = settings?.transcription_enabled !== false;

  const doSearch = async (query) => {
    if (query.length < 3) { setSearchResults([]); return; }
    setSearching(true);
    const res = await base44.functions.invoke('searchCustomerByPhone', { phone: query, name: query });
    setSearchResults(res.data?.clients || []);
    setSearching(false);
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    const timer = setTimeout(() => doSearch(val), 400);
    return () => clearTimeout(timer);
  };

  const selectClient = (client) => {
    setSelectedClient(client);
    setName([client.first_name, client.last_name].filter(Boolean).join(' ') || client.company_name);
    setPhone(client.mobile || client.phone || '');
    setEmail(client.email || '');
    setAddress([client.address_line1, client.city, client.postcode].filter(Boolean).join(', '));
    setIsNew(false);
    setSearchResults([]);
  };

  const handleNewCustomer = () => {
    setIsNew(true);
    setSelectedClient(null);
    setName('');
    setPhone(searchQuery.match(/^[\d\s\+]{7,}$/) ? searchQuery : '');
    setEmail('');
    setAddress('');
    setSearchResults([]);
  };

  const handleSubmit = () => {
    if (!name.trim() || !phone.trim()) return;
    onComplete({
      client_id: selectedClient?.id || null,
      customer_name: name,
      customer_phone: phone,
      customer_email: email,
      customer_address: address,
      is_new_customer: isNew || !selectedClient,
    });
  };

  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">Your Details</h2>
      <p className="text-slate-500 mb-6 text-lg">Enter your phone number to look up your account.</p>

      {!selectedClient && !isNew && (
        <div>
          <div className="relative mb-3">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Phone number or name..."
              className="w-full border-2 border-slate-200 rounded-2xl pl-12 pr-4 py-5 text-xl bg-slate-50 focus:outline-none focus:border-blue-400"
              inputMode="tel"
            />
          </div>

          {searching && <p className="text-center text-slate-400 py-3">Searching...</p>}

          {searchResults.length > 0 && (
            <div className="border-2 border-slate-200 rounded-2xl overflow-hidden mb-4 shadow-lg">
              {searchResults.map(c => (
                <button key={c.id} onClick={() => selectClient(c)}
                  className="w-full text-left px-5 py-4 hover:bg-blue-50 border-b border-slate-100 last:border-0 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                    <User className="h-5 w-5 text-blue-600" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-800">{c.company_name}</div>
                    <div className="text-sm text-slate-500">{c.phone || c.mobile} {c.email ? `· ${c.email}` : ''}</div>
                  </div>
                  <CheckCircle2 className="h-5 w-5 text-slate-300 ml-auto" />
                </button>
              ))}
            </div>
          )}

          {searchQuery.length >= 3 && !searching && searchResults.length === 0 && (
            <div className="text-center py-4">
              <p className="text-slate-500 mb-3">No existing customer found.</p>
            </div>
          )}

          <Button onClick={handleNewCustomer} variant="outline"
            className="w-full h-14 text-lg rounded-2xl border-2 border-dashed border-slate-300 text-slate-600 hover:border-blue-400 hover:text-blue-600">
            + Register as New Customer
          </Button>
        </div>
      )}

      {selectedClient && !isNew && (
        <div className="bg-green-50 border-2 border-green-300 rounded-2xl p-5 mb-4">
          <div className="flex items-center gap-3 mb-3">
            <CheckCircle2 className="h-6 w-6 text-green-600" />
            <span className="font-bold text-green-800 text-lg">Existing Customer Found!</span>
            <button onClick={() => { setSelectedClient(null); setSearchQuery(''); }} className="ml-auto text-sm text-slate-500 underline">Change</button>
          </div>
          <p className="font-semibold text-slate-800">{selectedClient.company_name}</p>
          <p className="text-slate-600">{selectedClient.mobile || selectedClient.phone}</p>
          <p className="text-slate-600">{selectedClient.email}</p>
        </div>
      )}

      {(isNew || selectedClient) && (
        <div className="space-y-4">
          {isNew && <p className="text-sm text-blue-600 font-medium bg-blue-50 px-4 py-2 rounded-xl">New customer – we'll create a record for you.</p>}
          <div>
            <label className="text-sm font-semibold text-slate-600 mb-1 block">Full Name *</label>
            <div className="flex gap-2">
              <Input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" className="h-14 text-lg rounded-xl border-2 flex-1" />
              {transcribeEnabled && isNew && (
                <AudioRecorder label="" onTranscription={(t) => setName(t)} className="flex-shrink-0" />
              )}
            </div>
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-600 mb-1 block">Phone Number *</label>
            <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="07700 000000" type="tel" inputMode="tel" className="h-14 text-lg rounded-xl border-2" />
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-600 mb-1 block">Email Address</label>
            <Input value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" type="email" inputMode="email" className="h-14 text-lg rounded-xl border-2" />
          </div>
          {isNew && (
            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1 block">Address (optional)</label>
              <Input value={address} onChange={e => setAddress(e.target.value)} placeholder="Your address" className="h-14 text-lg rounded-xl border-2" />
            </div>
          )}
        </div>
      )}

      <div className="flex gap-3 mt-6">
        <Button variant="outline" onClick={onBack} className="h-14 px-6 text-lg rounded-2xl">← Back</Button>
        <Button onClick={handleSubmit} disabled={!name.trim() || !phone.trim()}
          className="flex-1 h-14 text-xl rounded-2xl font-bold bg-blue-600 hover:bg-blue-700">
          Next: Priority & T&Cs →
        </Button>
      </div>
    </div>
  );
}