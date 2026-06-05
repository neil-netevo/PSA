import { CheckCircle2 } from 'lucide-react';

const STEPS = [
  { id: 0, label: 'Problem', emoji: '🔧', desc: 'What happened?' },
  { id: 1, label: 'Device', emoji: '💻', desc: 'About the device' },
  { id: 2, label: 'Accessories', emoji: '🔌', desc: 'What\'s included?' },
  { id: 3, label: 'Your Details', emoji: '👤', desc: 'Contact info' },
  { id: 4, label: 'Priority & T&Cs', emoji: '⚡', desc: 'How urgent?' },
];

export default function BookingProgressCards({ currentStep, completedSteps, onStepClick }) {
  return (
    <div className="grid grid-cols-5 gap-2 sm:gap-3">
      {STEPS.map((step) => {
        const isCompleted = completedSteps.includes(step.id);
        const isActive = currentStep === step.id;
        const canClick = isCompleted || step.id < currentStep;

        return (
          <button
            key={step.id}
            type="button"
            onClick={() => canClick && onStepClick(step.id)}
            className={`
              flex flex-col items-center p-3 sm:p-4 rounded-2xl border-2 transition-all text-center
              ${isCompleted ? 'bg-green-50 border-green-400 text-green-700 cursor-pointer' :
                isActive ? 'bg-blue-50 border-blue-400 text-blue-700 shadow-md' :
                'bg-gray-50 border-gray-200 text-gray-400 cursor-default'}
            `}
          >
            <span className="text-2xl sm:text-3xl mb-1">{step.emoji}</span>
            <span className="text-xs sm:text-sm font-bold leading-tight">{step.label}</span>
            <span className="text-xs mt-0.5 hidden sm:block opacity-70">{step.desc}</span>
            <div className="mt-1.5">
              {isCompleted
                ? <CheckCircle2 className="h-4 w-4 text-green-500 mx-auto" />
                : <div className={`h-4 w-4 rounded-full border-2 mx-auto ${isActive ? 'border-blue-400 bg-blue-400' : 'border-gray-300'}`} />
              }
            </div>
          </button>
        );
      })}
    </div>
  );
}