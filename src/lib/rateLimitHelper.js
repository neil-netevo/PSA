/**
 * Helper to prevent rate limit errors by batching requests
 */

export const batchRequests = async (requests, batchSize = 3, delayMs = 100) => {
  const results = [];
  for (let i = 0; i < requests.length; i += batchSize) {
    const batch = requests.slice(i, i + batchSize);
    const batchResults = await Promise.all(batch);
    results.push(...batchResults);
    if (i + batchSize < requests.length) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
  return results;
};

export const sequentialRequests = async (requests, delayMs = 50) => {
  const results = [];
  for (const request of requests) {
    results.push(await request);
    await new Promise(resolve => setTimeout(resolve, delayMs));
  }
  return results;
};