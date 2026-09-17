import { base44 } from "@/api/base44Client";

// Paginates through ALL records of an entity — the SDK caps each request at 5,000 records,
// so we page until a batch comes back short to guarantee nothing is missed.
export async function fetchAll(entityName, sort = "-created_date") {
  const PAGE = 5000;
  let all = [];
  let skip = 0;
  while (true) {
    const batch = await base44.entities[entityName].list(sort, PAGE, skip);
    all = all.concat(batch);
    if (batch.length < PAGE) break;
    skip += PAGE;
  }
  return all;
}

// Paginated version of filter() — same pattern, for filtered queries that may
// exceed the 5,000-record cap.
export async function fetchAllFilter(entityName, query, sort = "-created_date") {
  const PAGE = 5000;
  let all = [];
  let skip = 0;
  while (true) {
    const batch = await base44.entities[entityName].filter(query, sort, PAGE, skip);
    all = all.concat(batch);
    if (batch.length < PAGE) break;
    skip += PAGE;
  }
  return all;
}