import { PASSWORD_RULES } from "@/lib/passwordPolicy";

export function PasswordRequirements({ password }: { password: string }) {
  return (
    <ul
      id="password-requirements"
      className="mt-2 grid gap-1 text-[11px] sm:grid-cols-2"
      aria-live="polite"
    >
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(password);
        return (
          <li
            key={rule.id}
            className={`flex items-center gap-1.5 ${
              met ? "text-emerald-600" : "text-slate-500"
            }`}
          >
            <span aria-hidden="true" className="font-semibold">
              {met ? "✓" : "○"}
            </span>
            <span>{rule.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
