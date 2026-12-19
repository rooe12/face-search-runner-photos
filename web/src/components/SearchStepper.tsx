import { Check, Loader2 } from 'lucide-react';

export type SearchStage = 'idle' | 'compressing' | 'embedding' | 'matching';

const STEPS: Array<{ key: Exclude<SearchStage, 'idle'>; label: string; short: string }> = [
  { key: 'compressing', label: 'Nén ảnh tối ưu', short: 'Nén ảnh' },
  { key: 'embedding', label: 'Nhận diện khuôn mặt AI', short: 'Nhận diện AI' },
  { key: 'matching', label: 'Đối chiếu kho ảnh', short: 'Quét kho ảnh' },
];

export function SearchStepper({ stage }: { stage: SearchStage }) {
  if (stage === 'idle') return null;
  const activeIdx = STEPS.findIndex((s) => s.key === stage);

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-[#DFDCD3] bg-white p-3.5 shadow-[0_1px_3px_rgba(17,20,24,0.04)] sm:p-4"
    >
      <div className="grid grid-cols-3 gap-2">
        {STEPS.map((step, idx) => {
          const isDone = idx < activeIdx;
          const isCurrent = idx === activeIdx;

          return (
            <div
              key={step.key}
              className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition ${
                isCurrent
                  ? 'bg-[#FFF1EC] font-bold text-[#B8330F]'
                  : isDone
                    ? 'bg-[#E8F7F0] font-semibold text-[#097947]'
                    : 'bg-[#F8F7F4] font-medium text-[#4B5360]'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  isCurrent
                    ? 'bg-[#C93B14] text-white'
                    : isDone
                      ? 'bg-[#097947] text-white'
                      : 'bg-[#E8E6DF] text-[#4B5360]'
                }`}
              >
                {isDone ? (
                  <Check className="h-3 w-3" strokeWidth={3} />
                ) : isCurrent ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  idx + 1
                )}
              </span>
              <span className="truncate sm:hidden">{step.short}</span>
              <span className="hidden truncate sm:inline">{step.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
