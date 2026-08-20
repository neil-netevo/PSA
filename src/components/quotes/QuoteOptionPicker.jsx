import { CheckCircle2, Star, Package } from "lucide-react";

export default function QuoteOptionPicker({ quote, selectedOptionId, onSelect }) {
  const sections = quote.sections || [];
  const options = quote.options || [];
  if (options.length === 0) return null;

  const calcOptionTotal = (sectionIds) => {
    return sectionIds.reduce((sum, sid) => {
      const section = sections.find(s => s.id === sid);
      return sum + Number(section?.section_total_inc_vat || (section?.section_total || 0) * 1.2 || 0);
    }, 0);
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
              <div className="mt-3 space-y-1">
                {option.section_ids.map(sid => {
                  const sec = sections.find(s => s.id === sid);
                  return sec ? (
                    <p key={sid} className="text-xs text-slate-600 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 bg-primary rounded-full flex-shrink-0" /> {sec.title}
                    </p>
                  ) : null;
                })}
              </div>
              <div className="mt-4 pt-3 border-t border-slate-200">
                <p className="text-xs text-slate-500">Total inc. VAT</p>
                <p className="font-bold text-xl text-primary">£{total.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}