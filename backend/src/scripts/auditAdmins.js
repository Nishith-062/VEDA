// Lists every Admin account so self-registered admins (from before public Admin signup
// was closed) can be reviewed. Read-only.
// Usage: npm run audit-admins
import { connect, disconnect } from "./_cli.js";
import User from "../models/user.model.js";
import College from "../models/college.model.js";

try {
  await connect();

  const admins = await User.find({ role: "Admin" }).sort({ createdAt: 1 }).lean();
  const colleges = await College.find().select("name managers").lean();
  const collegeById = new Map(colleges.map((c) => [String(c._id), c]));

  console.log(`Found ${admins.length} admin account(s):\n`);
  console.table(
    admins.map((a) => {
      const college = collegeById.get(String(a.college_id));
      return {
        email: a.email,
        name: a.fullName,
        college: college?.name ?? "(none)",
        "listed as manager": college?.managers?.some((m) => String(m) === String(a._id)) ? "yes" : "NO",
        verified: a.isVerified ? "yes" : "no",
        created: a.createdAt ? new Date(a.createdAt).toISOString().slice(0, 10) : "?",
      };
    })
  );
  console.log(
    "\nAccounts with no college, or not listed as a manager, were most likely created through the old public signup."
  );
} catch (err) {
  console.error("❌ Failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnect();
}
