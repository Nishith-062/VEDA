import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ["Teacher", "Student", "Admin"],
      required: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    password: {
      type: String, // bcrypt hash
      required: true,
    },

    // Email verification (raw token is only ever in the email; we store its SHA-256)
    isVerified: {
      type: Boolean,
      default: false,
    },
    verificationTokenHash: String,
    verificationToken: String, // legacy plain-text tokens from before hashing
    verificationTokenExpires: Date,
    verificationSentAt: Date,

    // Password reset / invite links (SHA-256 of the token)
    resetTokenHash: String,
    resetTokenExpires: Date,
    resetSentAt: Date,
    // JWTs issued before this moment are rejected (logs out other sessions after a reset)
    passwordChangedAt: Date,

    // Teachers who sign up themselves wait for an admin of their college
    approvalStatus: {
      type: String,
      enum: ["pending", "approved"],
      default: "approved",
    },

    college_id: { type: mongoose.Schema.Types.ObjectId, ref: "College" },
    department_id: { type: mongoose.Schema.Types.ObjectId, ref: "Department" },
    department_name: String, // redundant field for faster query
  },

  { timestamps: true }
);

// Never send credentials to clients, whichever route serialises a user.
userSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.verificationToken;
    delete ret.verificationTokenHash;
    delete ret.verificationTokenExpires;
    delete ret.verificationSentAt;
    delete ret.resetTokenHash;
    delete ret.resetTokenExpires;
    delete ret.resetSentAt;
    delete ret.passwordChangedAt;
    return ret;
  },
});

const User = mongoose.model("User", userSchema);

export default User;
