// Zod checks once whether it may compile validators with `new Function` (faster parsing); the site's
// Content-Security-Policy forbids that, so the check would be reported as a violation on every page. jitless skips
// the check and uses the interpreter it falls back to anyway: same results.
import { z } from "zod";

z.config({ jitless: true });
