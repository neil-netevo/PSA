import React from 'react';

const priorityColors = {
  Critical: 'red',
  High: 'orange',
  Normal: 'slate',
  Medium: 'yellow',
  Low: 'blue'
};

const statusColors = {
  New: 'blue',
  Assigned: 'purple',
  Resolved: 'green',
  Escalated: 'red',
  'Waiting on Client': 'yellow',
  'In Diagnosis': 'orange',
  'Repair in Progress': 'purple',
  'QC Testing': 'cyan',
  'Ready for Collection': 'green',
  'Awaiting Parts': 'yellow',
  'Awaiting Device': 'slate',
  Active: 'green',
  Inactive: 'slate',
  Prospect: 'blue',
  'On Hold': 'yellow'
};

export const PriorityBadge = React.memo(({ priority }) => {
  const color = priorityColors[priority] || 'slate';
  return (
    <span className={`px-2 py-0.5 rounded text-xs bg-${color}-500/20 text-${color}-600`}>
      {priority}
    </span>
  );
});

export const StatusBadge = React.memo(({ status, hexColor }) => {
  if (hexColor) {
    const r = parseInt(hexColor.slice(1,3),16), g = parseInt(hexColor.slice(3,5),16), b = parseInt(hexColor.slice(5,7),16);
    return (
      <span style={{ backgroundColor: `rgba(${r},${g},${b},0.15)`, color: hexColor, border: `1px solid rgba(${r},${g},${b},0.3)` }}
        className="px-2 py-0.5 rounded text-xs font-medium">
        {status}
      </span>
    );
  }
  const color = statusColors[status] || 'slate';
  return (
    <span className={`px-2 py-0.5 rounded text-xs bg-${color}-500/20 text-${color}-600`}>
      {status}
    </span>
  );
});