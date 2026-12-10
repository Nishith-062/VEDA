export default function Footer() {
  return (
    <footer className="bg-white border-t border-gray-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row justify-between items-center gap-4">
        <p className="text-sm text-gray-500">
          © {new Date().getFullYear()} VEDA. All rights reserved.
        </p>
        <div className="flex gap-6 text-sm text-gray-500">
          <a href="#" className="hover:text-gray-700 transition">
            Privacy Policy
          </a>
          <a href="#" className="hover:text-gray-700 transition">
            Terms of Service
          </a>
          <a href="#" className="hover:text-gray-700 transition">
            Contact
          </a>
        </div>
      </div>
    </footer>
  );
}
