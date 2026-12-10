// Green (or red when `error`) message box; renders nothing without children.
export default function Notice({ error, children }) {
  if (!children) return null;
  return (
    <div className={`p-3 rounded mb-4 text-center ${error ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"}`}>
      {children}
    </div>
  );
}
