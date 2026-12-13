import React, { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { verifyEmail as verifyEmailRequest } from "../../api/auth.api";
import ResendVerification from "../../components/auth/ResendVerification";
// Updated to use simple, clean icons suitable for a professional look
import { Check, X, Loader2, Shield, Mail } from "lucide-react"; 

// --- Helper Components for Light Theme Layout ---

// A consistent card for all statuses
// iconColor: full static class names (text, bg and ring), so Tailwind can find them
const ProfessionalStatusCard = ({ icon: Icon, iconColor, title, message, actionButton }) => (
  <div className="w-full max-w-lg bg-white border border-gray-200 rounded-xl shadow-2xl p-10 md:p-12 text-center transition-all duration-300">
    
    {/* Icon Container with a colored ring and background for focus */}
    <div className="flex justify-center items-center mb-6">
      <div className={`p-4 rounded-full ring-2 ${iconColor}`}>
        <Icon className="w-8 h-8" />
      </div>
    </div>
    
    <h1 className="text-2xl font-bold text-gray-800 mb-3 tracking-wide">{title}</h1>
    <p className="text-gray-600 mb-8 leading-relaxed">{message}</p>
    
    {actionButton}
  </div>
);

// A clean, primary action button
const PrimaryButton = ({ onClick, children }) => (
  <button
    onClick={onClick}
    className="w-full sm:w-auto px-8 py-3 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 transition-colors duration-300 focus:outline-none focus:ring-4 focus:ring-blue-500/50"
  >
    {children}
  </button>
);

// --- Main Component (Functionality Unchanged) ---

const VerifyEmailPage = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState("");
  const [errorCode, setErrorCode] = useState(null);
  const [pendingApproval, setPendingApproval] = useState(false);
  // Send the link once: a second request (React StrictMode runs effects twice in dev)
  // answers "already verified" and would hide the result of the first.
  const requestedToken = useRef(null);

  useEffect(() => {
    if (requestedToken.current === token) return;
    requestedToken.current = token;

    const verifyEmail = async () => {
      try {
        const res = await verifyEmailRequest(token);
        const msg = res.data?.message?.toLowerCase() || "";

        if (msg.includes("already verified")) {
          setStatus("alreadyVerified");
          setMessage(res.data.message);
        } else {
          setStatus("success");
          setMessage(res.data.message || "Email verified successfully!");
          setPendingApproval(!!res.data.pendingApproval);
          // Pending teachers can't log in yet, so leave them on this page to read the note
          if (!res.data.pendingApproval) setTimeout(() => navigate("/login"), 3000);
        }
      } catch (err) {
        setStatus("error");
        setErrorCode(err.response?.data?.code || null);
        setMessage(err.response?.data?.message || "");
      }
    };

    verifyEmail();
  }, [token, navigate]);

  const canResend = errorCode === "TOKEN_EXPIRED" || errorCode === "TOKEN_INVALID";
  const errorMessage =
    errorCode === "TOKEN_EXPIRED"
      ? t("accLinkExpired")
      : errorCode === "TOKEN_INVALID"
        ? t("accLinkInvalid")
        : message || t("accGenericError");

  let content;

  switch (status) {
    case "loading":
      content = (
        <ProfessionalStatusCard
          icon={Loader2}
          iconColor="text-blue-600 bg-blue-600/10 ring-blue-500/20"
          title="Verifying Account"
          message="Please wait while we process your secure verification request. This may take a moment..."
          actionButton={<Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-500/50" />}
        />
      );
      break;

    case "success":
      content = (
        <ProfessionalStatusCard
          icon={Check}
          iconColor="text-green-600 bg-green-600/10 ring-green-500/20"
          title="Verification Successful"
          message={
            pendingApproval
              ? t("accVerifyPendingApproval")
              : "Your email has been successfully verified. You are now being redirected to the login page."
          }
          actionButton={
            <PrimaryButton onClick={() => navigate("/login")}>
              Go to Login
            </PrimaryButton>
          }
        />
      );
      break;

    case "alreadyVerified":
      content = (
        <ProfessionalStatusCard
          icon={Shield}
          iconColor="text-yellow-600 bg-yellow-600/10 ring-yellow-500/20"
          title="Account Already Active"
          message="This account is already verified. You may proceed directly to the login page."
          actionButton={
            <PrimaryButton onClick={() => navigate("/login")}>
              Go to Login
            </PrimaryButton>
          }
        />
      );
      break;

    case "error":
      content = (
        <ProfessionalStatusCard
          icon={X}
          iconColor="text-red-600 bg-red-600/10 ring-red-500/20"
          title="Verification Failed"
          message={errorMessage}
          actionButton={
            <>
              {canResend && <ResendVerification />}
              <div className="mt-6">
                <PrimaryButton onClick={() => navigate("/login")}>
                  Go to Login
                </PrimaryButton>
              </div>
            </>
          }
        />
      );
      break;

    default:
      content = null;
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50 p-4">
      {content}
    </div>
  );
};

export default VerifyEmailPage;