// One-off database migrations. Safe to run more than once.
// Usage: npm run migrate
//
// Phase 2:
//   - courses.faculty_id: unique → normal index (teachers can have several courses)
//   - departments.name: globally unique → unique per college ({ college_id, name })
import mongoose from "mongoose";
import { connect, disconnect } from "./_cli.js";

const dropIndexIfPresent = async (collection, name) => {
  const indexes = await collection.indexes().catch(() => []);
  if (indexes.some((i) => i.name === name)) {
    await collection.dropIndex(name);
    console.log(`  dropped ${collection.collectionName}.${name}`);
    return true;
  }
  return false;
};

try {
  await connect();
  const db = mongoose.connection.db;

  console.log("courses: allow several courses per teacher");
  const courses = db.collection("courses");
  const facultyIndex = (await courses.indexes().catch(() => [])).find((i) => i.name === "faculty_id_1");
  if (facultyIndex?.unique) await dropIndexIfPresent(courses, "faculty_id_1");
  await courses.createIndex({ faculty_id: 1 });
  console.log("  ok: faculty_id_1 (not unique)");

  console.log("departments: names unique per college");
  const departments = db.collection("departments");
  const dupes = await departments
    .aggregate([
      { $group: { _id: { college_id: "$college_id", name: "$name" }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
    ])
    .toArray();
  if (dupes.length) {
    console.error("  ❌ duplicate department names inside one college — fix these first:", dupes.map((d) => d._id));
    process.exitCode = 1;
  } else {
    await dropIndexIfPresent(departments, "name_1");
    await departments.createIndex({ college_id: 1, name: 1 }, { unique: true });
    console.log("  ok: college_id_1_name_1 (unique)");
  }

  console.log(process.exitCode ? "Finished with errors." : "✅ Migrations complete.");
} catch (err) {
  console.error("❌ Migration failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnect();
}
