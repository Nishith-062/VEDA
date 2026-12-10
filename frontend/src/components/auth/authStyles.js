// Shared Tailwind classes for the account pages.
export const inputClass =
  "w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500";

export const buttonClass = (disabled) =>
  `w-full py-2 rounded-lg font-semibold text-white transition ${
    disabled ? "bg-indigo-300 cursor-not-allowed" : "bg-indigo-600 hover:bg-indigo-700"
  }`;
