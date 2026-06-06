import { useState, useRef } from 'react';
import { Search, User, CheckCircle2 } from 'lucide-react';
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
  const [mobile, setMobile] = useState(data.customer_mobile || '');
  const [email, setEmail] = useState(data.customer_email || '');
  const [address, setAddress] = useState(data.customer_address || '');
  const [postcode, setPostcode] = useState(data.customer_postcode || '');
  const searchTimer = useRef(null);
  const transcribeEnabled = settings?.transcription_enabled !== false;

  const doSearch = async (query) => {
    if (query.length < 2) { setSearchResults([]); setSearching(false); return; }
    setSearching(true);
    // Search by both phone AND name simultaneously
    const looksLikePhone = /[\d]{4,}/.test(query);
    const res = await base44.functions.invoke('searchCustomerByPhone', {
      phone: looksLikePhone ? query : '',
      name: !looksLikePhone ? query : query, // always send name too
    });
    setSearchResults(res.data?.clients || []);
    setSearching(false);
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    clearTimeout(searchTimer.current);
    if (val.length < 2) { setSearchResults([]); return; }
    searchTimer.current = setTimeout(() => doSearch(val), 400);
  };

  const selectClient = (client) => {
    setSelectedClient(client);
    setName([client.first_name, client.last_name].filter(Boolean).join(' ') || client.company_name);
    setPhone(client.phone || '');
    setMobile(client.mobile || '');
    setEmail(client.email || '');
    setAddress([client.address_line1, client.city].filter(Boolean).join(', '));
    setPostcode(client.postcode || '');
    setIsNew(false);
    setSearchResults([]);
  };

  const handleNewCustomer = () => {
    setIsNew(true);
    setSelectedClient(null);
    setName('');
    setPhone(/^[\d\s\+\-]{5,}$/.test(searchQuery) ? searchQuery : '');
    setMobile('');
    setEmail('');
    setAddress('');
    setPostcode('');
    setSearchResults([]);
  };

  const handleSubmit = () => {
    if (!name.trim() || (!phone.trim() && !mobile.trim())) return;
    onComplete({
      client_id: selectedClient?.id || null,
      customer_name: name,
      customer_phone: phone,
      customer_mobile: mobile,
      customer_email: email,
      customer_address: address,
      customer_postcode: postcode,
      is_new_customer: isNew || !selectedClient,
    });
  };

  return (
    <div>
      <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">Your Details</h2>
      <p className="text-slate-500 mb-6 text-lg">Enter your phone number or name to find your account.</p>

      {!selectedClient && !isNew && (
        <div>
          <div className="relative mb-3">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
            <input
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Phone number or full name..."
              className="w-full border-2 border-slate-200 rounded-2xl pl-12 pr-4 py-5 text-xl bg-slate-50 focus:outline-none focus:border-blue-400"
              inputMode="search"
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

          {searchQuery.length >= 2 && !searching && searchResults.length === 0 && (
            <div className="text-center py-3">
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
          {selectedClient.phone && <p className="text-slate-600">📞 {selectedClient.phone}</p>}
          {selectedClient.mobile && <p className="text-slate-600">📱 {selectedClient.mobile}</p>}
          <p className="text-slate-600">{selectedClient.email}</p>
        </div>
      )}

      {(isNew || selectedClient) && (
        <div className="space-y-4">
          {isNew && <p className="text-sm text-blue-600 font-medium bg-blue-50 px-4 py-2 rounded-xl">New customer – we'll create a record for you.</p>}

          {/* Name */}
          <div>
            <label className="text-sm font-semibold text-slate-600 mb-1 block">Full Name *</label>
            <div className="flex gap-2 items-start">
              <Input value={name} onChange={e => setName(e.target.value)} placeholder="Your full name"
                className="h-14 text-lg rounded-xl border-2 flex-1" />
              {transcribeEnabled && (
                <AudioRecorder label="" onTranscription={(t) => setName(t.trim())} />
              )}
            </div>
          </div>

          {/* Business Number */}
          <div>
            <label className="text-sm font-semibold text-slate-600 mb-1 block">Business Number</label>
            <div className="flex gap-2 items-start">
              <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="01234 000000"
                type="tel" inputMode="tel" className="h-14 text-lg rounded-xl border-2 flex-1" />
              {transcribeEnabled && (
                <AudioRecorder label="" onTranscription={(t) => setPhone(t.replace(/\s+/g, ' ').trim())} />
              )}
            </div>
          </div>

          {/* Mobile Number */}
          <div>
            <label className="text-sm font-semibold text-slate-600 mb-1 block">Mobile Number *</label>
            <div className="flex gap-2 items-start">
              <Input value={mobile} onChange={e => setMobile(e.target.value)} placeholder="07700 000000"
                type="tel" inputMode="tel" className="h-14 text-lg rounded-xl border-2 flex-1" />
              {transcribeEnabled && (
                <AudioRecorder label="" onTranscription={(t) => setMobile(t.replace(/\s+/g, ' ').trim())} />
              )}
            </div>
          </div>

          {/* Email with mic */}
          <div>
            <label className="text-sm font-semibold text-slate-600 mb-1 block">Email Address</label>
            <div className="flex gap-2 items-start">
              <Input value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"
                type="email" inputMode="email" className="h-14 text-lg rounded-xl border-2 flex-1" />
              {transcribeEnabled && (
                <AudioRecorder label="" onTranscription={(t) => {
                  // clean up transcription to email format — remove spaces
                  setEmail(t.replace(/\s+/g, '').toLowerCase());
                }} />
              )}
            </div>
          </div>

          {/* Address with mic */}
          {isNew && (
            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1 block">Address (optional)</label>
              <div className="flex gap-2 items-start">
                <Input value={address} onChange={e => setAddress(e.target.value)} placeholder="Street address"
                  className="h-14 text-lg rounded-xl border-2 flex-1" />
                {transcribeEnabled && (
                  <AudioRecorder label="" onTranscription={(t) => setAddress(t.trim())} />
                )}
              </div>
            </div>
          )}

          {/* Postcode */}
          {isNew && (
            <div>
              <label className="text-sm font-semibold text-slate-600 mb-1 block">Postcode (optional)</label>
              <Input value={postcode} onChange={e => setPostcode(e.target.value.toUpperCase())} placeholder="e.g. SW1A 1AA"
                className="h-14 text-lg rounded-xl border-2 w-48" />
            </div>
          )}
        </div>
      )}

      <div className="flex gap-3 mt-6">
        <Button variant="outline" onClick={onBack} className="h-14 px-6 text-sm sm:text-lg rounded-2xl">← Back</Button>
        <Button onClick={handleSubmit} disabled={!name.trim() || (!phone.trim() && !mobile.trim())}
          className="flex-1 h-14 text-base sm:text-xl rounded-2xl font-bold bg-blue-600 hover:bg-blue-700">
           Device Details →
        </Button>
      </div>
    </div>
  );
}