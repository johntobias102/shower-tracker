// Run the scoring tests without a browser: node tests-node.mjs
import { tests } from "./tests.js";
let fail = 0;
for (const t of tests) {
  try { t.fn(); console.log("PASS", t.name); }
  catch (err) { fail++; console.log("FAIL", t.name, "-", err.message); }
}
console.log(`${tests.length - fail}/${tests.length} passed`);
process.exit(fail ? 1 : 0);
