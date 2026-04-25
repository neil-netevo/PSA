import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    
    // Get the last EPOS sale to determine next number
    const lastSale = await base44.asServiceRole.entities.Sale.list(
      '-created_date',
      1
    );
    
    let nextNum = 1;
    if (lastSale && lastSale.length > 0) {
      const lastSaleNum = lastSale[0].sale_number || '';
      const match = lastSaleNum.match(/EPOS(\d+)$/);
      if (match) {
        nextNum = parseInt(match[1], 10) + 1;
      }
    }
    
    const saleNumber = `EPOS${String(nextNum).padStart(6, '0')}`;
    
    return Response.json({ sale_number: saleNumber });
  } catch (error) {
    console.error('Error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});