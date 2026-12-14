/** Prints a new random secret (32 random bytes, base64url). Use for SESSION_SECRET, INVITE_TOKEN and FEED_TOKEN. */
import { randomToken } from '../src/lib/bytes.ts';

console.log(randomToken(32));
