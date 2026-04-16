const statusConfig = {
  draft:     { label: "Draft",     classes: "bg-slate-100 text-slate-600" },
  sent:      { label: "Sent",      classes: "bg-blue-100 text-blue-700 border border-blue-200" },
  viewed:    { label: "Viewed",    classes: "bg-cyan-100 text-cyan-700 border border-cyan-200" },
  approved:  { label: "Approved",  classes: "bg-green-100 text-green-700 border border-green-200" },
  rejected:  { label: "Rejected",  classes: "bg-red-100 text-red-700 border border-red-200" },
  expired:   { label: "Expired",   classes: "bg-amber-100 text-amber-700 border border-amber-200" },
  fulfilled: { label: "Fulfilled", classes: "bg-purple-100 text-purple-700 border border-purple-200" },
};

export default function QuoteStatusBadge({ status }) {
  const cfg = statusConfig[status] || statusConfig.draft;
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg.classes}`}>
      {cfg.label}
    </span>
  );
}