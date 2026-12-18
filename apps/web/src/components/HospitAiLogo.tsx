import React from "react";

export function HospitAiLogo({
  size = "md",
  theme = "light",
  showWordmark = true,
  accentColor,
}: {
  size?: "sm" | "md" | "lg";
  theme?: "light" | "dark";
  showWordmark?: boolean;
  accentColor?: string;
}) {
  const iconDims = size === "lg" ? "h-12 w-12" : size === "sm" ? "h-9 w-9" : "h-10 w-10";
  const textSize = size === "lg" ? "text-3xl" : size === "sm" ? "text-lg" : "text-xl";

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        fill="none"
        className={`${iconDims} shrink-0 drop-shadow-sm`}
        aria-label="HospitAI Logo"
      >
        <defs>
          <linearGradient id="hospitaiLogoGrad" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={accentColor || "#0F766E"} />
            <stop offset="55%" stopColor="#0D9488" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="44" height="44" rx="12" fill="url(#hospitaiLogoGrad)" />
        <rect x="19.5" y="10" width="9" height="28" rx="3" fill="#FFFFFF" fillOpacity="0.95" />
        <rect x="10" y="19.5" width="28" height="9" rx="3" fill="#FFFFFF" fillOpacity="0.95" />
        <path
          d="M11 24H17.5L20.5 17.5L24.5 30.5L27.5 22L29.5 24H37"
          stroke={accentColor || "#0F766E"}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="37" cy="11" r="2.6" fill="#67E8F9" />
      </svg>

      {showWordmark && (
        <span className={`${textSize} font-extrabold tracking-tight`}>
          <span className={theme === "dark" ? "text-white" : "text-slate-900"}>Hospit</span>
          <span className={theme === "dark" ? "text-teal-400" : "text-teal-700"}>AI</span>
        </span>
      )}
    </div>
  );
}
