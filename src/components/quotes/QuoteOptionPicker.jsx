import { CheckCircle2, Star, Package } from "lucide-react";
import { useVat, quoteGross } from "@/lib/vat";

const getColClass = (layout) => {
  if (Number(layout) === 1) return "grid-cols-1";
  if (Number(layout) === 2) return "grid-cols-1 sm:grid-cols-2";
  if (Number(layout) === 3) return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
  return "grid-cols-1";
};

export default function QuoteOptionPicker({ quote, selectedOptionId, onSelect }) {
  const vat = useVat(quote);
  const sections = quote.sections || [];
  const options = quote.options || [];
  if (options.length === 0) return null;

  const calcOptionTotal = (sectionIds) => {
    return sectionIds.reduce((sum, sid) => {
      const section = sections.find(s => s.id === sid);
      return sum + quoteGross(section?.section_total, section?.section_total_inc_vat, vat, quote);
    }, 0);
  };

  const getOptionItems = (sectionIds) => {
    const items = [];
    sectionIds.forEach(sid => {
      const section = sections.find(s => s.id === sid);
      if (section) {
        (section.items || []).forEach(item => {
          items.push({ ...item, sectionTitle: section.title });
        });
      }
    });
    return items;
  };

  const renderItems = (option) => {
    const items = getOptionItems(option.section_ids);
    const layout = option.layout ?? 2;
    if (items.length === 0) return null;

    if (String(layout) === "lines") {
      return (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="text-left px-2 py-1.5 font-semibold">Item</th>
                <th className="text-right px-2 py-1.5 font-semibold w-10">Qty</th>
                <th className="text-right px-2 py-1.5 font-semibold w-20">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map(item => (
                <tr key={item.id}>
                  <td className="px-2 py-1.5 text-slate-700">{item.name}</td>
                  <td className="text-right px-2 py-1.5 text-slate-500">{item.quantity}</td>
                  <td className="text-right px-2 py-1.5 font-medium text-slate-700">£{quoteGross(item.total_price, item.total_price_inc_vat, vat, quote).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div className={`grid ${getColClass(layout)} gap-2`}>
        {items.map(item => (
          <div key={item.id} className="border border-slate-200 rounded-lg p-2 bg-white">
            {item.image_url && (
              <img src={item.image_url} alt="" className="w-full h-16 object-contain mb-1.5 bg-white rounded" />
            )}
            <p className="text-xs font-medium text-slate-700 leading-tight line-clamp-2">{item.name}</p>
            <p className="text-xs text-primary font-semibold mt-0.5">£{quoteGross(item.total_price, item.total_price_inc_vat, vat, quote).toFixed(2)}</p>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="mb-6">
      <h3 className="font-bold text-lg mb-1">Choose an Option</h3>
      <p className="text-sm text-muted-foreground mb-4">
        Select the package that best fits your needs. You can fine-tune individual items after selecting.
      </p>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {options.map(option => {
          const isSelected = selectedOptionId === option.id;
          const total = calcOptionTotal(option.section_ids);
          return (
            <div key={option.id}
              className={`relative border-2 rounded-2xl p-5 cursor-pointer transition-all ${isSelected ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-slate-200 hover:border-slate-300 bg-white"}`}
              onClick={() => onSelect(option)}>
              {option.is_recommended && (
                <span className="absolute -top-3 left-4 bg-amber-500 text-white text-xs font-bold px-2 py-1 rounded-full flex items-center gap-1">
                  <Star className="w-3 h-3" /> Recommended
                </span>
              )}
              {isSelected && (
                <div className="absolute top-3 right-3 w-6 h-6 bg-primary rounded-full flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4 text-white" />
                </div>
              )}
              <div className="flex items-center gap-2 mb-1">
                <Package className="w-4 h-4 text-primary" />
                <h4 className="font-bold text-base">{option.name}</h4>
              </div>
              {option.description && <p className="text-sm text-muted-foreground mt-1">{option.description}</p>}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {option.section_ids.map(sid => {
                  const sec = sections.find(s => s.id === sid);
                  return sec ? (
                    <span key={sid} className="text-xs bg-slate-100 text-slate-600 rounded-full px-2 py-0.5">
                      {sec.title}
                    </span>
                  ) : null;
                })}
              </div>
              <div className="mt-3">
                {renderItems(option)}
              </div>
              <div className="mt-4 pt-3 border-t border-slate-200">
                <p className="text-xs text-slate-500">Total{vat.on ? " inc. VAT" : ""}</p>
                <p className="font-bold text-xl text-primary">£{total.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}