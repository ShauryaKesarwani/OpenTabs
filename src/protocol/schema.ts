import { z } from 'zod';

// MV3 extension CSP disallows runtime compilation, including Zod's JIT probe.
z.config({ jitless: true });
export { z };
