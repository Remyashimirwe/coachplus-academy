import Image from "next/image";
import { FiCheck } from "react-icons/fi";

type ProviderOption = { code: string; name: string };
type ProviderMark = { label: string; style: string; src?: string; width?: number; height?: number };

type ProviderSelectorProps = {
  label: string;
  providers: ProviderOption[];
  value: string;
  onChange: (providerCode: string) => void;
};

function providerMark(provider: ProviderOption): ProviderMark {
  const identity = `${provider.code} ${provider.name}`.toLowerCase();

  if (identity.includes("mtn")) return { label: "MTN", style: "bg-[#ffcc00]", src: "/wallet-providers/mtn.svg", width: 40, height: 20 };
  if (identity.includes("airtel")) return { label: "airtel", style: "bg-white", src: "/wallet-providers/airtel-africa.svg", width: 40, height: 40 };
  if (identity.includes("orange")) return { label: "orange", style: "bg-[#ff7900] text-white" };
  if (/m[- ]?pesa|safaricom/.test(identity)) return { label: "M-PESA", style: "bg-[#00a650] text-white" };
  if (/vodacom|vodafone/.test(identity)) return { label: "vodacom", style: "bg-[#e60000] text-white" };
  if (identity.includes("tigo")) return { label: "tigo", style: "bg-[#003da5] text-white" };
  if (identity.includes("moov")) return { label: "moov", style: "bg-[#0066b3] text-white" };
  if (identity.includes("telecel")) return { label: "telecel", style: "bg-[#e31837] text-white" };

  const initials = provider.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return { label: initials || provider.code.slice(0, 2).toUpperCase(), style: "bg-slate-100 text-slate-700" };
}

export default function ProviderSelector({ label, providers, value, onChange }: ProviderSelectorProps) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-medium text-slate-700">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label={label}>
        {providers.map((provider) => {
          const selected = value === provider.code;
          const mark = providerMark(provider);

          return (
            <button
              key={provider.code}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(provider.code)}
              className={`flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition ${selected ? "border-[#E91E63] bg-pink-50 ring-2 ring-pink-100" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"}`}
            >
              <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-lg px-1 text-[10px] font-extrabold tracking-tight ${mark.style}`}>
                {mark.src ? <Image src={mark.src} alt="" width={mark.width!} height={mark.height!} unoptimized className="max-h-10 max-w-10 object-contain" /> : mark.label}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-slate-900">{provider.name}</span>
                <span className="mt-0.5 block text-[10px] text-slate-500">{selected ? "Selected" : "Select provider"}</span>
              </span>
              <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${selected ? "border-[#E91E63] bg-[#E91E63] text-white" : "border-slate-300 text-transparent"}`}>
                <FiCheck className="size-3" />
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}