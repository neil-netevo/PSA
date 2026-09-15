import { base44 } from "@/api/base44Client";

// Paginates through ALL clients — the SDK caps each request at 5,000 records,
// so we page until a batch comes back short to guarantee nothing is missed.
export async function fetchAllClients(sort = "company_name") {
  const PAGE = 5000;
  let all = [];
  let skip = 0;
  while (true) {
    const batch = await base44.entities.Client.list(sort, PAGE, skip);
    all = all.concat(batch);
    if (batch.length < PAGE) break;
    skip += PAGE;
  }
  return all;
}