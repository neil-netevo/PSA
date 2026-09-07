import { useState, useEffect } from "react";
import { SECTION_CONFIG_MAP } from "@/lib/ticketSections";

/**
 * Vertical icon strip placed between the client sidebar and the ticket content.
 * Each icon scrolls to its corresponding section and highlights the active one.
 */
export default function TicketSectionNav({ enabledSections, sectionOrder, scrollContainerRef }) {
  const [activeSection, setActiveSection] = useState(null);

  const ordered = sectionOrder.filter(sid => enabledSections.includes(sid));
  const orderedKey = ordered.join(",");

  useEffect(() => {
    const container = scrollContainerRef?.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter(e => e.isIntersecting);
        if (visible.length > 0) {
          visible.sort((a, b) => b.intersectionRatio - a.intersectionRatio);
          setActiveSection(visible[0].target.id.replace("section-", ""));
        }
      },
      { root: container, rootMargin: "-10% 0px -70% 0px", threshold: [0, 0.25, 0.5, 1] }
    );

    ordered.forEach(sid => {
      const el = document.getElementById(`section-${sid}`);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderedKey, scrollContainerRef]);

  const scrollToSection = (sid) => {
    // Open the section (syncs localStorage so DraggableCollapsibleSection picks it up)
    const key = `ticket_detail_sections_${sid}_open`;
    localStorage.setItem(key, "true");
    window.dispatchEvent(new CustomEvent("openSection", { detail: { sectionId: sid } }));
    const el = document.getElementById(`section-${sid}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (ordered.length === 0) return null;

  return (
    <div className="w-12 flex-shrink-0 border-r border-border bg-card flex flex-col items-center py-2 gap-0.5 overflow-y-auto">
      {ordered.map(sid => {
        const config = SECTION_CONFIG_MAP[sid];
        if (!config) return null;
        const { icon: Icon, title, color } = config;
        const isActive = activeSection === sid;
        return (
          <button
            key={sid}
            onClick={() => scrollToSection(sid)}
            title={title}
            className={`w-9 h-9 flex items-center justify-center rounded-lg transition-colors relative ${isActive ? "bg-muted" : "hover:bg-muted/60"} ${color}`}
          >
            <Icon className="h-4 w-4" />
            {isActive && (
              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-current rounded-r-full" />
            )}
          </button>
        );
      })}
    </div>
  );
}