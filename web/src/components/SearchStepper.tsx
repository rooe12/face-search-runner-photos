import { Check, Loader2 } from 'lucide-react';

export type SearchStage = 'idle' | 'compressing' | 'embedding' | 'matching';

const STEPS: Array<{ key: Exclude<SearchStage, 'idle'>; label: string; short: string }> = [
  { key: 'compressing', label: 'Nén ảnh tối ưu 4G', short: 'Nén 4G' },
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
      className="rounded-2xl border border-[#E8E6DF] bg-white p-3.5 shadow-[0_1px_3px_rgba(17,20,24,0.04)] sm:p-4"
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
                  ? 'bg-[#FFF1EC] font-bold text-[#CC3D16]'
                  : isDone
                    ? 'bg-[#E8F7F0] font-semibold text-[#0D9459]'
                    : 'bg-[#F8F7F4] font-medium text-[#5A6270]'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  isCurrent
                    ? 'bg-[#E94E24] text-white'
                    : isDone
                      ? 'bg-[#0D9459] text-white'
                      : 'bg-[#E8E6DF] text-[#5A6270]'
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
