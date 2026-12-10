import { useState } from "react";
import toast from "react-hot-toast";
import { inviteAdmin } from "../../api/admin.api";

// Invites another administrator to this admin's college. They get an email link to set a password.
export default function InviteAdminModal({ isOpen, onClose }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await inviteAdmin({ fullName, email });
      toast.success(res.data.message || "Invite sent");
      setFullName("");
      setEmail("");
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not send the invite.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm z-50 px-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 relative">
        <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 text-gray-400 hover:text-gray-600">
          ✕
        </button>
        <h2 className="text-2xl font-semibold mb-1 text-gray-800">Invite an admin</h2>
        <p className="text-sm text-gray-500 mb-4">
          They'll get an email with a link to set their password. The link is valid for 24 hours.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Full name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full mt-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={sending}
            className="w-full bg-indigo-600 text-white py-2 rounded-lg hover:bg-indigo-700 transition-all disabled:opacity-50"
          >
            {sending ? "Sending..." : "Send invite"}
          </button>
        </form>
      </div>
    </div>
  );
}
