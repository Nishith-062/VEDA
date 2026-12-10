import { spawn } from "node:child_process";

// Runs a program, collecting stderr for error messages. Rejects on non-zero exit.
// `signal` (AbortSignal) kills the program, e.g. when the job's lease is lost.
export const runProgram = (bin, args, { signal } = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(bin, args, { signal, windowsHide: true });
    let stderr = "";
    child.stderr.on("data", (d) => {
      stderr = (stderr + d).slice(-4000);
    });
    child.stdout.on("data", () => {}); // drain
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${bin} exited with code ${code}: ${stderr.trim().split("\n").slice(-3).join(" | ")}`));
    });
  });
