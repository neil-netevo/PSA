import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import jsPDF from 'npm:jspdf@4.0.0';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload = await req.json();
    const { client_id } = payload;

    if (!client_id) {
      return Response.json({ error: 'Missing client_id' }, { status: 400 });
    }

    // Fetch client and all their invoices
    const [client, invoices] = await Promise.all([
      base44.entities.Client.get(client_id).catch(() => null),
      base44.entities.Invoice.filter({ client_id }),
    ]);

    if (!client) {
      return Response.json({ error: 'Client not found' }, { status: 404 });
    }

    // Generate PDF statement
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 15;
    let yPosition = margin;

    // Header
    pdf.setFontSize(20);
    pdf.text('INVOICE STATEMENT', margin, yPosition);
    yPosition += 10;

    // Client info
    pdf.setFontSize(11);
    pdf.text(`Client: ${client.company_name || 'Unknown'}`, margin, yPosition);
    yPosition += 6;
    if (client.address_line1) {
      pdf.setFontSize(9);
      const address = [client.address_line1, client.address_line2, client.city, client.postcode].filter(Boolean).join(', ');
      pdf.text(address, margin, yPosition);
      yPosition += 5;
    }
    if (client.email) {
      pdf.setFontSize(9);
      pdf.text(`Email: ${client.email}`, margin, yPosition);
      yPosition += 5;
    }
    if (client.phone) {
      pdf.setFontSize(9);
      pdf.text(`Phone: ${client.phone}`, margin, yPosition);
      yPosition += 5;
    }

    yPosition += 5;
    pdf.setFontSize(10);
    pdf.text(`Statement Date: ${new Date().toLocaleDateString('en-GB')}`, margin, yPosition);
    yPosition += 10;

    // Table header
    pdf.setFontSize(10);
    pdf.setTextColor(0);
    const columnPositions = {
      invoiceNumber: margin,
      date: margin + 30,
      dueDate: margin + 50,
      amount: margin + 70,
      paid: margin + 95,
      outstanding: margin + 120,
    };

    pdf.text('Invoice #', columnPositions.invoiceNumber, yPosition);
    pdf.text('Date', columnPositions.date, yPosition);
    pdf.text('Due Date', columnPositions.dueDate, yPosition);
    pdf.text('Amount', columnPositions.amount, yPosition);
    pdf.text('Paid', columnPositions.paid, yPosition);
    pdf.text('Outstanding', columnPositions.outstanding, yPosition);
    yPosition += 6;

    // Divider line
    pdf.setDrawColor(200);
    pdf.line(margin, yPosition, pageWidth - margin, yPosition);
    yPosition += 3;

    // Invoice rows
    pdf.setFontSize(9);
    let totalAmount = 0;
    let totalPaid = 0;
    let totalOutstanding = 0;

    invoices.forEach((inv) => {
      if (yPosition > pageHeight - 20) {
        pdf.addPage();
        yPosition = margin;
      }

      const amount = parseFloat(inv.total) || 0;
      const paid = parseFloat(inv.amount_paid) || 0;
      const outstanding = amount - paid;

      pdf.text(inv.invoice_number || inv.id.slice(0, 8), columnPositions.invoiceNumber, yPosition);
      pdf.text(inv.invoice_date || '—', columnPositions.date, yPosition);
      pdf.text(inv.due_date || '—', columnPositions.dueDate, yPosition);
      pdf.text(`£${amount.toFixed(2)}`, columnPositions.amount, yPosition);
      pdf.text(`£${paid.toFixed(2)}`, columnPositions.paid, yPosition);
      pdf.text(`£${outstanding.toFixed(2)}`, columnPositions.outstanding, yPosition);

      totalAmount += amount;
      totalPaid += paid;
      totalOutstanding += outstanding;
      yPosition += 5;
    });

    // Divider line
    pdf.setDrawColor(200);
    pdf.line(margin, yPosition, pageWidth - margin, yPosition);
    yPosition += 4;

    // Totals
    pdf.setFontSize(10);
    pdf.setFont(undefined, 'bold');
    pdf.text('TOTALS', columnPositions.invoiceNumber, yPosition);
    pdf.text(`£${totalAmount.toFixed(2)}`, columnPositions.amount, yPosition);
    pdf.text(`£${totalPaid.toFixed(2)}`, columnPositions.paid, yPosition);
    pdf.text(`£${totalOutstanding.toFixed(2)}`, columnPositions.outstanding, yPosition);

    // Convert to blob and upload
    const pdfBlob = pdf.output('blob');
    const fileName = `Statement-${client.company_name}-${new Date().toISOString().split('T')[0]}.pdf`;
    const file = new File([pdfBlob], fileName, { type: 'application/pdf' });

    const uploadResult = await base44.integrations.Core.UploadFile({ file });

    return Response.json({
      success: true,
      pdf_url: uploadResult.file_url,
      client_name: client.company_name,
      invoice_count: invoices.length,
      total_outstanding: totalOutstanding,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});