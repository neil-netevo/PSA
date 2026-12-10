import { useState, useEffect, useRef, useMemo } from "react";
import { productPriceFor } from "@/lib/pricing";
import { useVat } from "@/lib/vat";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Search, Plus, ShoppingCart, Printer, X, LayoutGrid, List, TrendingUp, History, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import ProductDetailPopup from "@/components/products/ProductDetailPopup";
import { usePaymentMethods } from "@/hooks/usePaymentMethods";
import { companyFor } from "@/lib/company";
import { escapeHtml } from "@/lib/escapeHtml";

const TILL_CLIENT_NAME = "Till1 Register";

export default function EPOS() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [clients, setClients] = useState([]);
  const [search, setSearch] = useState("");
  const [activeL1, setActiveL1] = useState(null);
  const [activeL2, setActiveL2] = useState(null);
  const [catFilter, setCatFilter] = useState("All");
  const [cart, setCart] = useState([]);
  const [client, setClient] = useState(null);
  const [walkIn, setWalkIn] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [paymentSplits, setPaymentSplits] = useState([]); // [{ type, amount }]
  const [splitType, setSplitType] = useState("Cash");
  const [splitAmount, setSplitAmount] = useState("");
  const [showPayModal, setShowPayModal] = useState(false);
  const [manualItem, setManualItem] = useState({ name: "", price: 0 });
  const [showManual, setShowManual] = useState(false);
  const [lastSale, setLastSale] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("tiles");
  const [inStockOnly, setInStockOnly] = useState(true);
  const [priceKeypad, setPriceKeypad] = useState(null); // { idx, value }
  const [sales, setSales] = useState([]);
  const [tillClient, setTillClient] = useState(null);
  const [showRecentSales, setShowRecentSales] = useState(false);
  const [barcodeNotFound, setBarcodeNotFound] = useState(null); // scanned barcode that had no match
  const vat = useVat(); // a sale is dated today
  const [showVatInclusiveRaw, setShowVatInclusive] = useState(false);
  const showVatInclusive = showVatInclusiveRaw && vat.on;
  const [vatInclusiveSettingId, setVatInclusiveSettingId] = useState(null);
  const [selectedProductDetail, setSelectedProductDetail] = useState(null);
  const paymentMethods = usePaymentMethods();
  const barcodeRef = useRef();
  const clickTimeoutRef = useRef(null);

  useEffect(() => {
    barcodeRef.current?.focus();
  }, []);

  const [hiddenCategoryIds, setHiddenCategoryIds] = useState(new Set());

  useEffect(() => {
    Promise.all([
      base44.entities.Product.list('name', 2000),
      base44.entities.ProductCategory.list('name', 200),
      base44.entities.Client.filter({ status: "Active" }, 'company_name', 1000),
      base44.entities.Sale.list("-created_date", 200),
      base44.entities.AppSetting.list('key', 500),
    ]).then(async ([p, c, cl, s, allSettings]) => {
      setProducts(p);
      setCategories(c);
      setClients(cl);
      setSales(s);
      const hiddenSetting = allSettings.find(s => s.key === "epos_hidden_categories");
      if (hiddenSetting?.value) {
        try {
          const ids = JSON.parse(hiddenSetting.value).map(String);
          setHiddenCategoryIds(new Set(ids));
        } catch {}
      }
      const vatSetting = allSettings.find(s => s.key === "epos_vat_inclusive");
      if (vatSetting) {
        setVatInclusiveSettingId(vatSetting.id);
        setShowVatInclusive(vatSetting.value === "true");
      }
      // Find or create the Till1 Register client
      let till = cl.find(x => x.company_name === TILL_CLIENT_NAME);
      if (!till) {
        till = await base44.entities.Client.create({ company_name: TILL_CLIENT_NAME, client_type: "Retail", status: "Active" });
      }
      setTillClient(till);
      setLoading(false);
    });
  }, []);

  const topSellerIds = useMemo(() => {
    const counts = {};
    sales.forEach(sale => {
      (sale.items || []).forEach(item => {
        if (item.product_id) {
          counts[item.product_id] = (counts[item.product_id] || 0) + (item.qty || 1);
        }
      });
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([id]) => id);
  }, [sales]);

  const l1Categories = categories.filter(c => !c.parent_id && !hiddenCategoryIds.has(String(c.id)));
  const l2Categories = categories.filter(c => c.parent_id === activeL1);
  const l3Categories = categories.filter(c => c.parent_id === activeL2);

  // Build a category ID map once for faster lookup
  const categoryChildMap = useMemo(() => {
    const map = {};
    categories.forEach(c => {
      if (c.parent_id) {
        if (!map[c.parent_id]) map[c.parent_id] = [];
        map[c.parent_id].push(c.id);
      }
    });
    return map;
  }, [categories]);

  // Get all descendant IDs recursively using the map
  const getDescendantIds = (id) => {
    const result = [id];
    const queue = [id];
    while (queue.length > 0) {
      const current = queue.shift();
      const children = categoryChildMap[current] || [];
      children.forEach(childId => { result.push(childId); queue.push(childId); });
    }
    return result;
  };

  // Build a map from any category ID to its top-level L1 ancestor
  const categoryL1Map = useMemo(() => {
    const map = {};
    categories.forEach(c => {
      if (!c.parent_id) {
        map[c.id] = c.id; // L1 maps to itself
      }
    });
    // Two passes to handle L2 and L3
    for (let pass = 0; pass < 2; pass++) {
      categories.forEach(c => {
        if (c.parent_id && !map[c.id] && map[c.parent_id]) {
          map[c.id] = map[c.parent_id];
        }
      });
    }
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = search.toLowerCase();
    return products
      .filter(p => {
        if (q) return p.name?.toLowerCase().includes(q) || p.barcode?.includes(q) || p.sku?.toLowerCase().includes(q);
        return true;
      })
      .filter(p => {
        // Always hide products whose top-level category is hidden
        if (p.category_id) {
          const l1Id = String(categoryL1Map[p.category_id] || p.category_id);
          if (hiddenCategoryIds.has(l1Id)) return false;
        }
        return true;
      })
      .filter(p => {
        if (catFilter === "All") return true;
        if (catFilter === "TopSellers") return topSellerIds.includes(p.id);
        if (!p.category_id) return false;
        const descendantIds = getDescendantIds(catFilter).map(String);
        return descendantIds.includes(String(p.category_id));
      })
      .filter(p => !inStockOnly || p.product_type === "Service" || (p.stock_quantity > 0))
      .sort((a, b) => {
        if (catFilter === "TopSellers") {
          return topSellerIds.indexOf(a.id) - topSellerIds.indexOf(b.id);
        }
        return (a.name || "").localeCompare(b.name || "");
      });
  }, [products, search, catFilter, inStockOnly, topSellerIds, hiddenCategoryIds, categoryL1Map]);

  const getVatRate = (p) => {
    if (!vat.on) return 0; // not VAT registered: no VAT on anything
    if (p.taxable === false) return 0;
    // If vat_rate is explicitly 0 AND taxable is not false, treat as 0% VAT
    // If vat_rate is null/undefined, default to 20%
    if (p.vat_rate === null || p.vat_rate === undefined) return vat.rate;
    return Number(p.vat_rate);
  };

  const addToCart = (product, qty = 1) => {
    setCart(prev => {
      const existing = prev.find(i => i.product_id === product.id);
      if (existing) return prev.map(i => i.product_id === product.id ? { ...i, qty: i.qty + qty } : i);
      // Always store the net (ex-VAT) price and the vat_rate — VAT is always shown separately in the cart
      const vatRate = getVatRate(product);
      const price = productPriceFor(product, client); // business price for Business / Both clients
      return [...prev, { product_id: product.id, name: product.name, price, vat_rate: vatRate, qty }];
    });
  };

  const removeFromCart = (idx) => setCart(prev => prev.filter((_, i) => i !== idx));
  const updateQty = (idx, qty) => {
    if (qty <= 0) { removeFromCart(idx); return; }
    setCart(prev => prev.map((i, n) => n === idx ? { ...i, qty } : i));
  };
  const updatePrice = (idx, rawPrice) => {
    const parsed = parseFloat(rawPrice) || 0;
    setCart(prev => prev.map((i, n) => {
      if (n !== idx) return i;
      // If Inc VAT mode, entered value is inc-VAT — convert to ex-VAT for storage
      if (showVatInclusive) {
        const vatRate = i.vat_rate || 0;
        const exVat = vatRate > 0 ? Math.round((parsed / (1 + vatRate / 100)) * 100) / 100 : parsed;
        return { ...i, price: exVat };
      }
      return { ...i, price: parsed };
    }));
  };

  const subtotal = cart.reduce((s, i) => s + (i.price * i.qty), 0);
  const vatAmount = cart.reduce((s, i) => s + (i.price * i.qty * ((i.vat_rate || 0) / 100)), 0);
  const total = subtotal + vatAmount;
  const totalPaid = paymentSplits.reduce((s, p) => s + parseFloat(p.amount || 0), 0);
  const remaining = total - totalPaid;
  const change = Math.max(0, totalPaid - total);

  const handleBarcodeScan = (e) => {
    if (e.key === "Enter") {
      const trimmed = search.trim();
      if (!trimmed) return;
      // Match by barcode OR SKU
      const prod = products.find(p =>
        (p.barcode && p.barcode.trim() === trimmed) ||
        (p.sku && p.sku.trim() === trimmed)
      );
      if (prod) {
        addToCart(prod);
        setSearch("");
        setBarcodeNotFound(null);
      } else {
        // Always show not found for any unmatched scan/search via Enter
        setBarcodeNotFound(trimmed);
      }
    }
  };

  const completeSale = async () => {
    // Get next consecutive receipt number
    const receiptRes = await base44.functions.invoke("getNextReceiptNumber", {});
    const saleNum = receiptRes.data?.sale_number || `EPOS${Date.now().toString().slice(-6)}`;
    const effectiveClientId = client?.id || tillClient?.id || null;
    const effectiveClientName = client ? (client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim()) : TILL_CLIENT_NAME;
    const amountPaid = totalPaid;

    // Determine payment type label
    const paymentTypeLabel = paymentSplits.length === 1
      ? paymentSplits[0].type
      : "Mixed";

    // Build invoice line items from cart
    // If VAT-inclusive mode was active, prices in cart already include VAT (vat_rate=0).
    // For invoice, store the net unit_price and correct vat_rate.
    const invoiceItems = cart.map(i => {
      const storedVatRate = i.vat_rate || 0;
      // If vat_rate is 0 and showVatInclusive was true, price is inc-VAT — back-calculate net
      const netPrice = (storedVatRate === 0 && showVatInclusive)
        ? i.price / 1.2  // default 20% back-calculation for display; actual saved to invoice as paid total
        : i.price;
      const prod = products.find(p => p.id === i.product_id);
      return {
        description: i.name,
        quantity: i.qty,
        unit_price: i.price,  // keep as stored (inc or ex VAT)
        vat_rate: storedVatRate,
        total: i.price * i.qty,
        product_id: i.product_id || "",
        cost_price: prod ? (Number(prod.cost_price) || 0) : 0,
      };
    });

    // Create invoice first
    const invoiceNum = await base44.functions.invoke("getNextInvoiceNumber", {});
    const today = new Date().toISOString().split("T")[0];
    // Build payments array so the invoice shows up in the All Payments view
    const invoicePayments = paymentSplits.map(sp => ({
      payment_date: today,
      amount: parseFloat(sp.amount) || 0,
      payment_type: sp.type,
      reference: saleNum,
      notes: "EPOS Sale",
    }));
    const invoice = await base44.entities.Invoice.create({
      invoice_number: invoiceNum?.data?.invoice_number || saleNum,
      client_id: effectiveClientId,
      status: amountPaid >= total ? "Paid" : "Partial",
      invoice_date: today,
      due_date: today,
      items: invoiceItems,
      subtotal,
      vat_amount: vatAmount,
      total,
      amount_paid: amountPaid,
      payments: invoicePayments,
      payment_terms: "Immediate",
      source_type: "EPOS",
      source_id: saleNum,
      notes: `EPOS Sale — ${paymentTypeLabel}`,
    });

    const saleData = {
      sale_number: saleNum,
      client_id: effectiveClientId,
      client_name: effectiveClientName,
      items: cart, subtotal, vat_amount: vatAmount, total,
      amount_paid: amountPaid,
      change,
      payment_type: paymentTypeLabel,
      payment_split: paymentSplits,
      status: "Completed",
      invoice_id: invoice.id,
      served_by: "Operator"
    };
    const sale = await base44.entities.Sale.create(saleData);

    // Decrement stock for physical products. Track updates so we can refresh the
    // local product list afterwards — without this, the next sale reads stale
    // stock_quantity from state and overwrites the previous decrement.
    const stockUpdates = {};
    for (const item of cart) {
      const prod = products.find(p => p.id === item.product_id);
      if (prod && prod.product_type !== "Service" && prod.maintain_stock !== false) {
        const newStock = (prod.stock_quantity || 0) - item.qty;
        await base44.entities.Product.update(prod.id, { stock_quantity: newStock });
        stockUpdates[prod.id] = newStock;
      }
      // Create consignment payout record if this is a consignment product
      if (prod && prod.is_consignment && prod.consignment_client_id) {
        const lineTotal = item.price * item.qty;
        const feeAmount = prod.consignment_fee_type === "fixed"
          ? prod.consignment_fee_value * item.qty
          : prod.consignment_fee_type === "retained_amount"
          ? prod.consignment_fee_value
          : lineTotal * ((prod.consignment_fee_value || 0) / 100);
        const payoutAmount = lineTotal - feeAmount;
        await base44.entities.ConsignmentPayout.create({
          client_id: prod.consignment_client_id,
          sale_id: sale.id,
          sale_number: saleNum,
          invoice_id: invoice.id,
          product_id: prod.id,
          product_name: prod.name || "",
          sell_price: item.price,
          quantity: item.qty,
          consignment_fee_type: prod.consignment_fee_type || "percentage",
          consignment_fee_value: prod.consignment_fee_value || 0,
          fee_amount: Math.round(feeAmount * 100) / 100,
          payout_amount: Math.round(payoutAmount * 100) / 100,
          status: "Pending",
        }).catch(err => console.error("Consignment payout creation failed:", err));
      }
    }

    // Refresh local product stock so the tiles and any subsequent sale see the decremented values
    if (Object.keys(stockUpdates).length > 0) {
      setProducts(prev => prev.map(p => stockUpdates[p.id] !== undefined ? { ...p, stock_quantity: stockUpdates[p.id] } : p));
    }

    setSales(prev => [sale, ...prev]);
    setLastSale({ sale, invoice, cartSnapshot: cart, clientSnapshot: client });
    setCart([]);
    setShowPayModal(false);
    setPaymentSplits([]);
    setSplitType("Cash");
    setSplitAmount("");

    // Auto-print receipt after sale completes
    try {
      await printReceiptFromSale(sale, invoice, cart, client);
    } catch (err) {
      console.error('Auto-print failed:', err);
    }
  };

  const printReceiptFromSale = async (saleObj, invoiceObj, cartItems, saleClient) => {
    const { printWithSettings } = await import("@/utils/printWithSettings.js");
    const saleNum = saleObj?.sale_number || "";
    const saleDate = saleObj?.created_date ? new Date(saleObj.created_date) : new Date();
    const dateStr = saleDate.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) + " " + saleDate.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    const effectiveClient = saleClient?.company_name !== TILL_CLIENT_NAME ? saleClient : null;
    const customerName = effectiveClient ? (effectiveClient.company_name || `${effectiveClient.first_name || ""} ${effectiveClient.last_name || ""}`.trim()) : null;
    const customerEmail = effectiveClient?.email || "";
    const customerAddr = [effectiveClient?.address_line1, effectiveClient?.city, effectiveClient?.postcode].filter(Boolean).join(", ");
    const customerPhone = effectiveClient?.mobile || effectiveClient?.phone || "";
    const items = cartItems || saleObj?.items || [];
    const saleSubtotal = saleObj?.subtotal ?? items.reduce((s, i) => s + (i.price * i.qty), 0);
    const saleVat = saleObj?.vat_amount ?? 0;
    const saleTotal = saleObj?.total ?? saleSubtotal + saleVat;
    const saleAmountPaid = saleObj?.amount_paid ?? saleTotal;
    const salePaymentType = saleObj?.payment_type || "";
    const saleChange = saleObj?.change || 0;
    const invoiceNum = invoiceObj?.invoice_number || "";

    const itemRows = items.map(i => {
      const price = i.price ?? i.unit_price ?? 0;
      const qty = i.qty ?? i.quantity ?? 1;
      const lineTotal = price * qty;
      return `<tr>
        <td style="padding:4px 0;vertical-align:top;font-size:11px">
          ${i.name || i.description || ""}
          <div style="font-size:10px;color:#555;margin-top:1px">${qty} × £${Number(price).toFixed(2)}</div>
        </td>
        <td style="padding:4px 0;text-align:right;vertical-align:top;font-size:11px;white-space:nowrap">£${lineTotal.toFixed(2)}</td>
      </tr>`;
    }).join("");

    const barcodeUrl = `https://barcodeapi.org/api/128/${encodeURIComponent(saleNum)}`;
    const co = await companyFor(saleObj);

    const receiptHtml = `<!DOCTYPE html><html><head><meta charset="utf-8">
    <style>
      @page { size: 80mm auto; margin: 4mm; }
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; width: 72mm; margin: 0 auto; padding: 0; color: #000; }
      .center { text-align: center; }
      .bold { font-weight: bold; }
      .title { font-size: 16px; font-weight: bold; letter-spacing: 2px; margin: 6px 0 4px; }
      .company { font-size: 13px; font-weight: bold; margin: 2px 0; }
      .divider { border: none; border-top: 1px solid #000; margin: 6px 0; }
      .divider-dash { border: none; border-top: 1px dashed #000; margin: 6px 0; }
      table { width: 100%; border-collapse: collapse; }
      .col-head { font-size: 10px; font-weight: bold; border-bottom: 1px solid #000; padding-bottom: 3px; }
      .summary-row { display: flex; justify-content: flex-end; gap: 8px; font-size: 11px; margin: 1px 0; }
      .summary-label { text-align: right; min-width: 110px; }
      .summary-val { text-align: right; min-width: 55px; }
      .pay-total { font-size: 13px; font-weight: bold; }
      .approved { font-size: 14px; font-weight: bold; letter-spacing: 1px; margin: 10px 0 6px; }
    </style>
    </head><body>
      <div class="center">
        <div class="title">RECEIPT</div>
        <div class="company">${escapeHtml(co.company_name)}</div>
        ${co.company_phone ? `<div style="font-size:10px;margin:2px 0">${escapeHtml(co.company_phone)}</div>` : ""}
        ${co.address_one_line ? `<div style="font-size:10px">${escapeHtml(co.address_one_line)}</div>` : ""}
        ${co.vat_registered && co.company_vat_number ? `<div style="font-size:10px">VAT No: ${escapeHtml(co.company_vat_number)}</div>` : ""}
      </div>

      <hr class="divider" style="margin:8px 0"/>

      <div class="center bold" style="font-size:12px;margin:4px 0">SALE</div>

      <div class="center" style="margin:4px 0">
        <div style="font-size:11px">Receipt Number: ${saleNum}</div>
        ${invoiceNum ? `<div style="font-size:10px;color:#555">Invoice: ${invoiceNum}</div>` : ""}
        <div style="font-size:11px">Date: ${dateStr}</div>
      </div>

      <hr class="divider-dash"/>

      ${customerName ? `<div style="margin:4px 0;font-size:11px">
        <div class="bold">${customerName}</div>
        ${customerEmail ? `<div>${customerEmail}</div>` : ""}
        ${customerAddr ? `<div>${customerAddr}</div>` : ""}
        ${customerPhone ? `<div>${customerPhone}</div>` : ""}
      </div>
      <hr class="divider-dash"/>` : ""}

      <table>
        <thead>
          <tr>
            <th class="col-head" style="text-align:left">Description</th>
            <th class="col-head" style="text-align:right;width:60px">Total</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>

      <hr class="divider-dash"/>

      <div class="summary-row"><span class="summary-label">Subtotal:</span><span class="summary-val">£${Number(saleSubtotal).toFixed(2)}</span></div>
      ${Number(saleVat) > 0 || co.vat_registered ? `<div class="summary-row"><span class="summary-label">VAT:</span><span class="summary-val">£${Number(saleVat).toFixed(2)}</span></div>` : ""}
      <div class="summary-row"><span class="summary-label">Total:</span><span class="summary-val">£${Number(saleTotal).toFixed(2)}</span></div>

      <hr class="divider-dash"/>

      ${(saleObj?.payment_split?.length > 1
        ? saleObj.payment_split.map(sp => `<div class="summary-row"><span class="summary-label">${sp.type}:</span><span class="summary-val">£${Number(sp.amount).toFixed(2)}</span></div>`).join("")
        : `<div class="summary-row"><span class="summary-label">Payment Method:</span><span class="summary-val">${salePaymentType}</span></div>`
      )}
      <div class="summary-row pay-total"><span class="summary-label">Amount Paid:</span><span class="summary-val">£${Number(saleAmountPaid).toFixed(2)}</span></div>
      ${saleChange > 0 ? `<div class="summary-row"><span class="summary-label">Change Given:</span><span class="summary-val">£${Number(saleChange).toFixed(2)}</span></div>` : ""}

      <hr class="divider"/>

      <div class="center approved">APPROVED - THANK YOU</div>

      <div class="center" style="margin-top:8px">
        <img src="${barcodeUrl}" style="max-width:100%;height:40px" alt="${saleNum}" />
        <div style="font-size:9px;margin-top:2px">${saleNum}</div>
      </div>
    </body></html>`;

    await printWithSettings(receiptHtml, "receipts");
  };

  const printReceipt = async () => {
    if (!lastSale) return;
    try {
      await printReceiptFromSale(lastSale.sale, lastSale.invoice, lastSale.cartSnapshot, lastSale.clientSnapshot);
    } catch (err) {
      console.error('Print error:', err);
      alert('Print failed: ' + err.message);
    }
  };

  const reprintSale = async (sale) => {
    try {
      // For reprints, fetch the linked invoice if available
      let invoice = null;
      if (sale.invoice_id) {
        const invs = await base44.entities.Invoice.filter({ id: sale.invoice_id });
        invoice = invs[0] || null;
      }
      // Resolve client (skip if it's the till client)
      let saleClient = null;
      if (sale.client_id && sale.client_id !== tillClient?.id) {
        const cls = await base44.entities.Client.filter({ id: sale.client_id });
        saleClient = cls[0] || null;
      }
      await printReceiptFromSale(sale, invoice, sale.items, saleClient);
    } catch (err) {
      console.error('Reprint error:', err);
      alert('Reprint failed: ' + err.message);
    }
  };

  const toggleVatInclusive = async () => {
    const newVal = !showVatInclusiveRaw;
    setShowVatInclusive(newVal);
    if (vatInclusiveSettingId) {
      await base44.entities.AppSetting.update(vatInclusiveSettingId, { value: String(newVal) });
    } else {
      const created = await base44.entities.AppSetting.create({ key: "epos_vat_inclusive", value: String(newVal), category: "epos" });
      setVatInclusiveSettingId(created.id);
    }
  };

  // On tiles: show ex-VAT or inc-VAT price depending on checkbox
  // Defined as a closure that captures current showVatInclusive value
  const displayPrice = useMemo(() => (p) => {
    const base = productPriceFor(p, client);
    if (!showVatInclusive) return base;
    const rate = getVatRate(p);
    return +(base * (1 + rate / 100)).toFixed(2);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showVatInclusive, vat.on, vat.rate, client]);

  const getCatName = (id) => categories.find(c => c.id === id)?.name || "";

  return (
    <div className="flex h-[calc(100vh-52px-48px)] bg-background overflow-hidden">
      {/* Product Grid */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="p-4 border-b border-border bg-card space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input ref={barcodeRef} value={search} onChange={e => setSearch(e.target.value)} onKeyDown={handleBarcodeScan}
                placeholder="Search or scan barcode..." className="pl-9" />
            </div>
            <div className="flex border border-border rounded-md overflow-hidden flex-shrink-0">
              <button onClick={() => setViewMode("tiles")} className={`px-2 py-1.5 transition-colors ${viewMode === "tiles" ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted"}`}>
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button onClick={() => setViewMode("list")} className={`px-2 py-1.5 transition-colors ${viewMode === "list" ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted"}`}>
                <List className="h-4 w-4" />
              </button>
            </div>
            <label className="flex items-center gap-1.5 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap flex-shrink-0">
              <input type="checkbox" checked={inStockOnly} onChange={e => setInStockOnly(e.target.checked)} className="rounded" />
              In Stock
            </label>
            {vat.on && <label className="flex items-center gap-1.5 text-sm text-muted-foreground cursor-pointer select-none whitespace-nowrap flex-shrink-0">
              <input type="checkbox" checked={showVatInclusive} onChange={() => toggleVatInclusive()} className="rounded" />
              Inc. VAT
            </label>}
            <Button variant="outline" size="sm" onClick={() => setShowManual(true)} className="flex-shrink-0">
              <Plus className="h-4 w-4 mr-1" /> Manual
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowRecentSales(true)} className="flex-shrink-0">
              <History className="h-4 w-4 mr-1" /> Recent
            </Button>
          </div>
          {/* Barcode not found banner */}
          {barcodeNotFound && (
            <div className="flex items-center justify-between gap-3 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
              <div className="flex items-center gap-2 text-amber-700 text-sm">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>Barcode <span className="font-mono font-semibold">{barcodeNotFound}</span> not found in database.</span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <Button size="sm" className="h-7 text-xs bg-amber-500 hover:bg-amber-600 text-white"
                  onClick={() => { window.location.href = `/products?new=true&barcode=${encodeURIComponent(barcodeNotFound)}`; }}>
                  <Plus className="h-3 w-3 mr-1" /> Create Product
                </Button>
                <button onClick={() => { setBarcodeNotFound(null); setSearch(""); }} className="text-amber-500 hover:text-amber-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Category Tiers — shows one tier at a time, drilling down progressively */}
          {!activeL1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button onClick={() => { setCatFilter("All"); setActiveL1(null); setActiveL2(null); }}
                className={`flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 ${
                  catFilter === "All" ? "bg-primary border-primary text-primary-foreground shadow-md" : "bg-card border-border text-foreground hover:border-primary hover:bg-muted"
                }`}>All</button>
              <button onClick={() => { setCatFilter("TopSellers"); setActiveL1(null); setActiveL2(null); }}
                className={`flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 flex items-center gap-1.5 ${
                  catFilter === "TopSellers" ? "bg-amber-500 border-amber-500 text-white shadow-md" : "bg-card border-border text-foreground hover:border-amber-400 hover:bg-muted"
                }`}>
                <TrendingUp className="h-3.5 w-3.5" /> Top Sellers
              </button>
              {l1Categories.map(cat => (
                <button key={cat.id} onClick={() => {
                  const hasChildren = categories.some(c => c.parent_id === cat.id);
                  setActiveL1(cat.id);
                  setActiveL2(null);
                  setCatFilter(cat.id);
                }}
                  className="flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 bg-card border-border text-foreground hover:border-blue-400 hover:bg-muted">
                  {cat.name}
                </button>
              ))}
            </div>
          )}

          {/* L2 Sub-categories — shown after L1 selected */}
          {activeL1 && !activeL2 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button onClick={() => { setCatFilter("All"); setActiveL1(null); setActiveL2(null); }}
                className="flex-shrink-0 px-3 py-2 rounded-xl text-sm font-semibold border-2 bg-card border-border text-muted-foreground hover:bg-muted flex items-center gap-1.5">
                ← All
              </button>
              <button onClick={() => setCatFilter(activeL1)}
                className={`flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 ${
                  catFilter === activeL1 ? "bg-primary border-primary text-primary-foreground shadow-md" : "bg-card border-border text-foreground hover:border-primary hover:bg-muted"
                }`}>
                All {getCatName(activeL1)}
              </button>
              {l2Categories.map(cat => (
                <button key={cat.id} onClick={() => {
                  const hasChildren = categories.some(c => c.parent_id === cat.id);
                  setActiveL2(cat.id);
                  setCatFilter(cat.id);
                }}
                  className="flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 bg-card border-border text-foreground hover:border-blue-400 hover:bg-muted">
                  {cat.name}
                </button>
              ))}
              {l2Categories.length === 0 && (
                <span className="text-xs text-muted-foreground self-center italic">No subcategories</span>
              )}
            </div>
          )}

          {/* L3 Sub-sub-categories — shown after L2 selected */}
          {activeL1 && activeL2 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button onClick={() => { setActiveL2(null); setCatFilter(activeL1); }}
                className="flex-shrink-0 px-3 py-2 rounded-xl text-sm font-semibold border-2 bg-card border-border text-muted-foreground hover:bg-muted flex items-center gap-1.5">
                ← {getCatName(activeL1)}
              </button>
              <button onClick={() => setCatFilter(activeL2)}
                className={`flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 ${
                  catFilter === activeL2 ? "bg-primary border-primary text-primary-foreground shadow-md" : "bg-card border-border text-foreground hover:border-primary hover:bg-muted"
                }`}>
                All {getCatName(activeL2)}
              </button>
              {l3Categories.map(cat => (
                <button key={cat.id} onClick={() => setCatFilter(cat.id)}
                  className={`flex-shrink-0 px-4 py-2 rounded-xl text-sm font-semibold transition-all border-2 ${
                      catFilter === cat.id ? "bg-primary border-primary text-primary-foreground shadow-md" : "bg-card border-border text-foreground hover:border-primary hover:bg-muted"
                    }`}>{cat.name}</button>
              ))}
              {l3Categories.length === 0 && (
                <span className="text-xs text-muted-foreground self-center italic">No subcategories</span>
              )}
            </div>
          )}
        </div>
        <div className={`flex-1 overflow-y-auto p-4 content-start ${viewMode === "tiles" ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3" : "flex flex-col gap-2"}`}>
          {loading ? <div className="col-span-4 text-center text-muted-foreground py-12">Loading...</div>
            : filteredProducts.map(p => viewMode === "tiles" ? (
              <button key={p.id} 
                onClick={() => {
                  if (clickTimeoutRef.current) clearTimeout(clickTimeoutRef.current);
                  clickTimeoutRef.current = setTimeout(() => { addToCart(p); }, 300);
                }}
                onDoubleClick={(e) => {
                  e.preventDefault();
                  if (clickTimeoutRef.current) clearTimeout(clickTimeoutRef.current);
                  if (e.ctrlKey) setSelectedProductDetail(p);
                }}
                className="bg-card border border-border rounded-xl p-3 hover:border-primary hover:bg-muted transition-all text-left active:scale-95">
                {p.photo_url && <img src={p.photo_url} className="w-full h-20 object-cover rounded-lg mb-2" alt="" />}
                <p className="text-sm font-medium text-foreground leading-snug">{p.name}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{p.sku}</p>
                <p className="text-green-600 font-bold mt-1">£{displayPrice(p).toFixed(2)}{vat.on && (showVatInclusive ? <span className="text-xs font-normal text-muted-foreground ml-1">inc. VAT</span> : <span className="text-xs font-normal text-muted-foreground ml-1">ex. VAT</span>)}</p>
                {p.stock_quantity !== undefined && p.product_type !== "Service" && (
                  <p className={`text-xs mt-0.5 ${p.stock_quantity <= 0 ? "text-red-500" : "text-muted-foreground"}`}>
                    Stock: {p.stock_quantity}
                  </p>
                )}
              </button>
            ) : (
              <button key={p.id} onClick={() => addToCart(p)}
                className="bg-card border border-border rounded-lg px-4 py-2.5 hover:border-primary hover:bg-muted transition-all text-left active:scale-95 flex items-center gap-4">
                {p.photo_url && <img src={p.photo_url} className="w-10 h-10 object-cover rounded-md flex-shrink-0" alt="" />}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{p.name}</p>
                  {p.sku && <p className="text-xs text-muted-foreground">{p.sku}</p>}
                </div>
                {p.stock_quantity !== undefined && p.product_type !== "Service" && (
                  <p className={`text-xs flex-shrink-0 ${p.stock_quantity <= 0 ? "text-red-500" : "text-muted-foreground"}`}>
                    Stock: {p.stock_quantity}
                  </p>
                )}
                <p className="text-green-600 font-bold text-sm flex-shrink-0">£{displayPrice(p).toFixed(2)}{vat.on && (showVatInclusive ? <span className="text-xs font-normal text-muted-foreground ml-1">inc. VAT</span> : <span className="text-xs font-normal text-muted-foreground ml-1">ex. VAT</span>)}</p>
              </button>
            ))}
        </div>
      </div>

      {/* Cart */}
      <div className="w-80 flex flex-col bg-card border-l border-border overflow-hidden">
        <div className="p-3 border-b border-border">
          <div className="mb-2">
            <span className="text-xs text-muted-foreground">Customer <span className="italic">(leave blank for walk-in)</span></span>
          </div>
          <ClientSearchPicker selectedClient={client} onSelect={setClient} placeholder="Search customer..." />
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="flex items-center gap-2 mb-2">
            <ShoppingCart className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium text-foreground">{cart.length} item{cart.length !== 1 ? "s" : ""}</span>
          </div>
          {cart.length === 0 && <p className="text-muted-foreground text-sm text-center py-8">Cart is empty</p>}
          {cart.map((item, idx) => (
            <div key={idx} className="bg-muted rounded-lg p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-foreground font-medium leading-snug flex-1"
                  onDoubleClick={() => item.product_id && !String(item.product_id).startsWith("manual-") && navigate(`/products/${item.product_id}`)}
                  title={item.product_id && !String(item.product_id).startsWith("manual-") ? "Double-click to open product" : ""}
                  style={item.product_id && !String(item.product_id).startsWith("manual-") ? { cursor: "pointer" } : undefined}>{item.name}</p>
                <button onClick={() => removeFromCart(idx)} className="text-muted-foreground hover:text-red-500 flex-shrink-0 p-1"><X className="h-5 w-5" /></button>
              </div>
              <div className="flex items-center gap-2 mt-2">
                <button onClick={() => updateQty(idx, item.qty - 1)} className="w-10 h-10 rounded-lg bg-background border border-border text-foreground text-xl font-bold flex items-center justify-center active:scale-95 touch-manipulation">−</button>
                <span className="text-base text-foreground w-8 text-center font-semibold">{item.qty}</span>
                <button onClick={() => updateQty(idx, item.qty + 1)} className="w-10 h-10 rounded-lg bg-background border border-border text-foreground text-xl font-bold flex items-center justify-center active:scale-95 touch-manipulation">+</button>
                <input
                  type="number"
                  value={showVatInclusive && item.vat_rate > 0
                    ? +((item.price * (1 + item.vat_rate / 100)).toFixed(2))
                    : item.price}
                  key={`price-${idx}-${item.price}-${showVatInclusive}`}
                  onChange={e => updatePrice(idx, e.target.value)}
                  step="0.01"
                  onClick={() => setPriceKeypad({ idx, value: showVatInclusive && item.vat_rate > 0
                    ? ((item.price * (1 + item.vat_rate / 100)).toFixed(2))
                    : item.price.toFixed(2) })}
                  className="w-24 bg-background border border-input rounded-lg px-2 py-3 text-base font-medium text-foreground cursor-pointer text-right"
                />
                <span className="text-green-600 text-sm font-semibold whitespace-nowrap">£{(item.price * item.qty * (1 + (item.vat_rate || 0) / 100)).toFixed(2)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-border p-3 space-y-1 flex-shrink-0 bg-card">
          {vat.on && <div className="flex justify-between text-sm text-muted-foreground"><span>Subtotal (ex. VAT)</span><span>£{subtotal.toFixed(2)}</span></div>}
          {vat.on && <div className="flex justify-between text-sm text-muted-foreground"><span>VAT</span><span>£{vatAmount.toFixed(2)}</span></div>}
          <div className="flex justify-between text-lg font-bold text-foreground"><span>Total</span><span>£{total.toFixed(2)}</span></div>
          <div className="flex gap-2 pt-2">
            <Button className="flex-1 bg-red-100 hover:bg-red-200 text-red-700 font-bold text-base h-14 border border-red-200 rounded-xl" variant="ghost" onClick={() => setCart([])}>Cancel</Button>
            <Button className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold text-base h-14 rounded-xl" onClick={() => { setPaymentSplits([]); setSplitType("Cash"); setSplitAmount(""); setShowPayModal(true); }} disabled={cart.length === 0}>Pay £{total.toFixed(2)}</Button>
          </div>
          {lastSale && (
            <Button variant="outline" size="sm" className="w-full mt-1" onClick={printReceipt}>
              <Printer className="h-4 w-4 mr-1" /> Print Receipt
            </Button>
          )}
        </div>
      </div>

      {/* Numeric Keypad Modal */}
      {priceKeypad !== null && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-2xl p-5 w-72 shadow-2xl">
            <h3 className="text-foreground font-semibold mb-3 text-center">Set Price{vat.on ? (showVatInclusive ? " (inc. VAT)" : " (ex. VAT)") : ""}</h3>
            <div className="bg-muted rounded-xl px-4 py-3 text-right text-2xl font-bold text-foreground mb-4 min-h-[3rem]">
              £{priceKeypad.value || "0"}
            </div>
            <div className="grid grid-cols-3 gap-2 mb-2">
              {["7","8","9","4","5","6","1","2","3"].map(k => (
                <button key={k} onClick={() => setPriceKeypad(p => ({
                  ...p,
                  value: p.value === "0" ? k : p.value + k
                }))}
                  className="h-14 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xl font-semibold active:scale-95 touch-manipulation transition-transform">
                  {k}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 mb-4">
              <button onClick={() => setPriceKeypad(p => ({
                ...p,
                value: p.value.includes(".") ? p.value : p.value + "."
              }))}
                className="h-14 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xl font-semibold active:scale-95 touch-manipulation transition-transform">
                .
              </button>
              <button onClick={() => setPriceKeypad(p => ({
                  ...p,
                  value: p.value === "0" ? "0" : p.value + "0"
                }))}
                className="h-14 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xl font-semibold active:scale-95 touch-manipulation transition-transform">
                0
              </button>
              <button onClick={() => setPriceKeypad(p => ({
                ...p,
                value: p.value.length > 1 ? p.value.slice(0, -1) : "0"
              }))}
                className="h-14 rounded-xl bg-muted hover:bg-muted/80 text-red-500 text-xl font-semibold active:scale-95 touch-manipulation transition-transform">
                ⌫
              </button>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setPriceKeypad(null)}>Cancel</Button>
              <Button className="flex-1 bg-green-600 hover:bg-green-700 text-white" onClick={() => {
                updatePrice(priceKeypad.idx, priceKeypad.value);
                setPriceKeypad(null);
              }}>Set Price</Button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Item Modal */}
      {showManual && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-xl p-4 w-72 shadow-xl">
            <h3 className="text-foreground font-semibold mb-3">Add Manual Item</h3>
            <Input value={manualItem.name} onChange={e => setManualItem(m => ({ ...m, name: e.target.value }))} placeholder="Item description" className="mb-2" />
            <Input type="number" value={manualItem.price} onChange={e => setManualItem(m => ({ ...m, price: parseFloat(e.target.value) || 0 }))}
              placeholder={!vat.on ? "Price" : showVatInclusive ? "Price inc. VAT" : "Price ex. VAT"} className="mb-1" />
            {vat.on && <p className="text-xs text-muted-foreground mb-3">{showVatInclusive ? `Price entered inc. VAT (${vat.rate}% assumed)` : "Price entered ex. VAT"}</p>}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setShowManual(false)}>Cancel</Button>
              <Button className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => {
                if (manualItem.name) {
                  const exVatPrice = showVatInclusive ? Math.round((manualItem.price / (1 + vat.rate / 100)) * 100) / 100 : manualItem.price;
                  addToCart({ id: `manual-${Date.now()}`, name: manualItem.name, sell_price: exVatPrice, vat_rate: vat.on ? vat.rate : 0, product_type: "Service" });
                }
                setManualItem({ name: "", price: 0 }); setShowManual(false);
              }}>Add</Button>
            </div>
          </div>
        </div>
      )}

      {/* Recent Sales Modal */}
      {showRecentSales && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h3 className="font-semibold text-foreground">Recent EPOS Sales</h3>
              <button onClick={() => setShowRecentSales(false)} className="text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
            </div>
            <div className="overflow-y-auto flex-1 p-3 space-y-2">
              {sales.filter(s => s.sale_number?.startsWith("EPOS")).slice(0, 50).map(sale => (
                <div key={sale.id} className="flex items-center justify-between bg-muted rounded-lg px-3 py-2 gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{sale.sale_number}</p>
                    <p className="text-xs text-muted-foreground">{sale.client_name} · {new Date(sale.created_date).toLocaleString("en-GB", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" })}</p>
                    <p className="text-xs text-muted-foreground">{sale.payment_type} · {sale.status}</p>
                  </div>
                  <p className="text-sm font-bold text-foreground whitespace-nowrap">£{Number(sale.total).toFixed(2)}</p>
                  <Button size="sm" variant="outline" onClick={() => reprintSale(sale)} className="flex-shrink-0">
                    <Printer className="h-3.5 w-3.5 mr-1" /> Reprint
                  </Button>
                </div>
              ))}
              {sales.filter(s => s.sale_number?.startsWith("EPOS")).length === 0 && (
                <p className="text-muted-foreground text-sm text-center py-8">No EPOS sales found</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-xl p-5 w-96 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-foreground font-semibold">Payment</h3>
              <button onClick={() => { setShowPayModal(false); setPaymentSplits([]); setSplitType("Cash"); setSplitAmount(""); }} className="text-muted-foreground hover:text-foreground"><X className="h-5 w-5" /></button>
            </div>

            {/* Totals summary */}
            <div className="bg-muted rounded-lg p-3 mb-4 space-y-1 text-sm">
              <div className="flex justify-between text-muted-foreground"><span>Total</span><span className="font-bold text-foreground">£{total.toFixed(2)}</span></div>
              {paymentSplits.length > 0 && <>
                <div className="flex justify-between text-muted-foreground"><span>Paid</span><span className="text-green-600 font-semibold">£{totalPaid.toFixed(2)}</span></div>
                <div className="flex justify-between font-bold"><span>{remaining > 0 ? "Still Owed" : "Change"}</span><span className={remaining > 0 ? "text-red-500" : "text-green-600"}>£{Math.abs(remaining).toFixed(2)}</span></div>
              </>}
            </div>

            {/* Existing payment splits */}
            {paymentSplits.length > 0 && (
              <div className="space-y-1.5 mb-3">
                {paymentSplits.map((sp, i) => (
                  <div key={i} className="flex items-center justify-between bg-primary/10 border border-primary/30 rounded-lg px-3 py-2">
                    <span className="text-sm font-medium text-primary">{sp.type}</span>
                    <span className="text-sm font-bold text-primary">£{Number(sp.amount).toFixed(2)}</span>
                    <button onClick={() => setPaymentSplits(prev => prev.filter((_, n) => n !== i))} className="text-muted-foreground hover:text-red-500 ml-2"><X className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            )}

            {/* Add a payment line */}
            {remaining > 0 || paymentSplits.length === 0 ? (
              <div className="space-y-2 mb-4">
                <label className="text-xs text-muted-foreground block">Payment Type</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {paymentMethods.map(type => (
                    <button key={type} onClick={() => setSplitType(type)}
                      className={`p-2 rounded-lg border text-xs transition-colors ${splitType === type ? "border-primary bg-primary/10 text-primary font-semibold" : "border-border text-muted-foreground hover:border-input"}`}>
                      {type}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 items-center">
                  <Input
                    type="number"
                    value={splitAmount}
                    onChange={e => setSplitAmount(e.target.value)}
                    placeholder={remaining > 0 ? remaining.toFixed(2) : total.toFixed(2)}
                    className="flex-1"
                    onKeyDown={e => e.key === "Enter" && splitAmount && setSplitAmount(s => s) && document.getElementById("addSplitBtn").click()}
                  />
                  <Button id="addSplitBtn" variant="outline" onClick={() => {
                    const amt = parseFloat(splitAmount) || (remaining > 0 ? remaining : total);
                    setPaymentSplits(prev => [...prev, { type: splitType, amount: amt }]);
                    setSplitAmount("");
                  }}>Add</Button>
                  {remaining > 0 && (
                    <Button variant="outline" className="text-xs whitespace-nowrap px-2" onClick={() => {
                      setPaymentSplits(prev => [...prev, { type: splitType, amount: remaining }]);
                      setSplitAmount("");
                    }}>Exact</Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-2 text-center mb-4">
                <p className="text-green-600 font-bold text-lg">Change: £{change.toFixed(2)}</p>
              </div>
            )}

            <Button
              className="w-full bg-green-600 hover:bg-green-700 text-white"
              disabled={paymentSplits.length === 0}
              onClick={completeSale}
            >
              {totalPaid < total
                ? `Part Payment — £${totalPaid.toFixed(2)} of £${total.toFixed(2)}`
                : `Complete Sale — £${totalPaid.toFixed(2)} paid`}
            </Button>
          </div>
        </div>
      )}
      {selectedProductDetail && products.find(p => p.id === selectedProductDetail.id) && (
        <ProductDetailPopup
          product={products.find(p => p.id === selectedProductDetail.id)}
          onClose={() => setSelectedProductDetail(null)}
        />
      )}
    </div>
  );
}