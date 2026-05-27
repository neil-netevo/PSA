import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Score a record by how much data it has (higher = more complete)
function scoreClient(c) {
  const fields = ['email','mobile','phone','home_phone','address_line1','city','postcode','vat_number','website','notes','caller_id','company_number','account_number'];
  return fields.reduce((acc, f) => acc + (c[f] ? 1 : 0), 0) + (c.tags?.length || 0);
}

function scoreTicket(t) {
  return (t.description?.length || 0) + (t.time_spent_minutes || 0) + (t.parts?.length || 0) + (t.file_attachments?.length || 0) + (t.tags?.length || 0);
}

function scoreInvoice(inv) {
  return (inv.items?.length || 0) * 10 + (inv.payments?.length || 0) * 5 + (inv.notes?.length || 0);
}

// Merge two client objects, keeping the best data from each
function mergeClients(primary, secondary) {
  const fields = [
    'email','mobile','phone','home_phone','address_line1','address_line2','city','county','postcode','country',
    'website','vat_number','company_number','account_number','caller_id','notes','custom_notes',
    'payment_terms','credit_limit','client_type','status','sla_policy_id','contract_id',
    'netlock_tenant_id','netlock_tenant_guid','netlock_location','quote_contact_name','quote_contact_email',
    'first_name','last_name'
  ];
  const merged = { ...primary };
  for (const f of fields) {
    if (!merged[f] && secondary[f]) merged[f] = secondary[f];
  }
  // Merge tags
  const tags = [...new Set([...(primary.tags || []), ...(secondary.tags || [])])];
  if (tags.length) merged.tags = tags;
  // Merge booleans - true wins
  for (const f of ['sms_opt_in','email_opt_in','newsletter_opt_in','gdpr_consent']) {
    if (secondary[f] === true) merged[f] = true;
  }
  return merged;
}

function normalizeCompanyName(name) {
  if (!name) return '';
  return name.toLowerCase().trim().replace(/\s+/g, ' ').replace(/[^a-z0-9 ]/g, '');
}

function normalizePhone(p) {
  if (!p) return '';
  return p.replace(/\D/g, '').replace(/^0/, '44');
}

function normalizeEmail(e) {
  if (!e) return '';
  return e.toLowerCase().trim();
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user || user.role !== 'admin') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { mode = 'all' } = await req.json().catch(() => ({}));
  const results = { clients: {}, tickets: {}, invoices: {} };

  // ─── CLIENTS ──────────────────────────────────────────────────────────────
  if (mode === 'all' || mode === 'clients') {
    const allClients = await base44.asServiceRole.entities.Client.list();
    
    // Build duplicate groups by: same normalized company name, OR same email, OR same phone
    const nameMap = {};
    const emailMap = {};
    const phoneMap = {};
    const grouped = new Map(); // clientId -> groupId
    const groups = [];

    const getOrCreateGroup = (ids) => {
      // Find any existing group containing these ids
      let existingGroup = null;
      for (const id of ids) {
        if (grouped.has(id)) {
          existingGroup = groups[grouped.get(id)];
          break;
        }
      }
      if (!existingGroup) {
        existingGroup = [];
        groups.push(existingGroup);
      }
      const gIdx = groups.indexOf(existingGroup);
      for (const id of ids) {
        if (!grouped.has(id)) {
          grouped.set(id, gIdx);
          const client = allClients.find(c => c.id === id);
          if (client && !existingGroup.find(c => c.id === id)) existingGroup.push(client);
        }
      }
      return existingGroup;
    };

    for (const c of allClients) {
      if (c.archived) continue;
      const name = normalizeCompanyName(c.company_name);
      const email = normalizeEmail(c.email);
      const phone = normalizePhone(c.mobile || c.phone || c.caller_id);

      if (name) nameMap[name] = [...(nameMap[name] || []), c.id];
      if (email) emailMap[email] = [...(emailMap[email] || []), c.id];
      if (phone && phone.length >= 10) phoneMap[phone] = [...(phoneMap[phone] || []), c.id];
    }

    for (const [, ids] of Object.entries(nameMap)) {
      if (ids.length > 1) getOrCreateGroup(ids);
    }
    for (const [, ids] of Object.entries(emailMap)) {
      if (ids.length > 1) getOrCreateGroup(ids);
    }
    for (const [, ids] of Object.entries(phoneMap)) {
      if (ids.length > 1) getOrCreateGroup(ids);
    }

    const dupGroups = groups.filter(g => g.length > 1);
    let clientsMerged = 0, clientsDeleted = 0;
    const clientErrors = [];

    const entityTypes = [
      'Ticket','Invoice','Asset','Contract','RecurringSchedule','Quote',
      'ClientNote','ClientContact','ClientCommsLog','SecureCredential',
      'ClientCredit','CRMTask','Appointment','AcronisClient',
    ];

    for (const group of dupGroups) {
      // Sort by score descending — keep the most complete record
      group.sort((a, b) => scoreClient(b) - scoreClient(a));
      const primary = group[0];
      const secondaries = group.slice(1);

      // Merge all secondary data into primary
      let mergedData = { ...primary };
      for (const sec of secondaries) {
        mergedData = mergeClients(mergedData, sec);
      }

      // Update primary
      try {
        await base44.asServiceRole.entities.Client.update(primary.id, mergedData);
        clientsMerged++;
      } catch (e) {
        clientErrors.push(`merge ${primary.id}: ${e.message}`);
      }

      // Reassign all related records from secondaries to primary, then delete secondaries
      for (const sec of secondaries) {
        for (const entityType of entityTypes) {
          try {
            const records = await base44.asServiceRole.entities[entityType].filter({ client_id: sec.id });
            for (const record of records) {
              await base44.asServiceRole.entities[entityType].update(record.id, { client_id: primary.id });
              await sleep(50);
            }
          } catch (_) {}
        }
        try {
          await base44.asServiceRole.entities.Client.delete(sec.id);
          clientsDeleted++;
          await sleep(150);
        } catch (e) {
          clientErrors.push(`delete ${sec.id}: ${e.message}`);
        }
      }
    }

    results.clients = { duplicateGroups: dupGroups.length, merged: clientsMerged, deleted: clientsDeleted, errors: clientErrors };
  }

  // ─── TICKETS ──────────────────────────────────────────────────────────────
  if (mode === 'all' || mode === 'tickets') {
    const allTickets = await base44.asServiceRole.entities.Ticket.list();
    const byNumber = {};
    for (const t of allTickets) {
      const key = t.ticket_number;
      if (!key) continue;
      if (!byNumber[key]) byNumber[key] = [];
      byNumber[key].push(t);
    }

    let ticketsDeleted = 0;
    const ticketErrors = [];

    for (const [, group] of Object.entries(byNumber)) {
      if (group.length <= 1) continue;
      // Keep the one with the most data
      group.sort((a, b) => scoreTicket(b) - scoreTicket(a));
      const keep = group[0];
      const toDelete = group.slice(1);

      // Migrate notes from duplicates to keeper
      for (const dup of toDelete) {
        try {
          const notes = await base44.asServiceRole.entities.TicketNote.filter({ ticket_id: dup.id }).catch(() => []);
          for (const note of notes) {
            await base44.asServiceRole.entities.TicketNote.update(note.id, { ticket_id: keep.id });
            await sleep(50);
          }
          // Merge parts if any
          if (dup.parts?.length) {
            const existingParts = keep.parts || [];
            const allParts = [...existingParts, ...dup.parts];
            await base44.asServiceRole.entities.Ticket.update(keep.id, { parts: allParts });
          }
          await base44.asServiceRole.entities.Ticket.delete(dup.id);
          ticketsDeleted++;
          await sleep(150);
        } catch (e) {
          ticketErrors.push(`${dup.id}: ${e.message}`);
        }
      }
    }

    const dupGroups = Object.values(byNumber).filter(g => g.length > 1).length;
    results.tickets = { duplicateGroups: dupGroups, deleted: ticketsDeleted, errors: ticketErrors };
  }

  // ─── INVOICES ──────────────────────────────────────────────────────────────
  if (mode === 'all' || mode === 'invoices') {
    const allInvoices = await base44.asServiceRole.entities.Invoice.list();
    const byNumber = {};
    for (const inv of allInvoices) {
      const key = inv.invoice_number;
      if (!key) continue;
      if (!byNumber[key]) byNumber[key] = [];
      byNumber[key].push(inv);
    }

    let invoicesDeleted = 0, paymentsDeduped = 0;
    const invoiceErrors = [];

    for (const [, group] of Object.entries(byNumber)) {
      if (group.length > 1) {
        group.sort((a, b) => scoreInvoice(b) - scoreInvoice(a));
        const keep = group[0];
        const toDelete = group.slice(1);

        // Merge payments and items from duplicates into keeper
        let mergedPayments = [...(keep.payments || [])];
        let mergedItems = [...(keep.items || [])];

        for (const dup of toDelete) {
          if (dup.payments?.length) mergedPayments = [...mergedPayments, ...dup.payments];
          if (dup.items?.length && keep.items?.length === 0) mergedItems = dup.items;
          try {
            await base44.asServiceRole.entities.Invoice.delete(dup.id);
            invoicesDeleted++;
            await sleep(100);
          } catch (e) {
            invoiceErrors.push(`${dup.id}: ${e.message}`);
          }
        }

        // Deduplicate merged payments
        const seen = new Set();
        const dedupedPayments = mergedPayments.filter(p => {
          const k = `${p.payment_date}|${p.amount}|${p.payment_type}`;
          if (seen.has(k)) { paymentsDeduped++; return false; }
          seen.add(k); return true;
        });

        await base44.asServiceRole.entities.Invoice.update(keep.id, { payments: dedupedPayments, items: mergedItems });
      } else {
        // Still deduplicate payments on single invoices
        const inv = group[0];
        if (inv.payments?.length > 1) {
          const seen = new Set();
          const deduped = inv.payments.filter(p => {
            const k = `${p.payment_date}|${p.amount}|${p.payment_type}`;
            if (seen.has(k)) { paymentsDeduped++; return false; }
            seen.add(k); return true;
          });
          if (deduped.length < inv.payments.length) {
            await base44.asServiceRole.entities.Invoice.update(inv.id, { payments: deduped });
          }
        }
      }
    }

    const dupGroups = Object.values(byNumber).filter(g => g.length > 1).length;
    results.invoices = { duplicateGroups: dupGroups, deleted: invoicesDeleted, paymentsDeduped, errors: invoiceErrors };
  }

  return Response.json({ success: true, results });
});