/**
 * Creates a password hash for GROUP_PASSWORD_HASH or ADMIN_PASSWORD_HASH.
 *
 *   npm run hash-password            (asks for the password twice, hidden)
 *   echo -n 'secret' | npm run hash-password   (reads it from standard input)
 *
 * Prints only the hash. The password itself is never stored anywhere.
 */
import { createInterface } from 'node:readline';
import { hashPassword, DEFAULT_ITERATIONS } from '../src/auth/password.ts';

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const rlAny = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    let muted = false;
    rlAny._writeToOutput = (s: string) => {
      if (!muted) rlAny.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function readStdin(): Promise<string> {
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  return data.replace(/\r?\n$/, '');
}

const iterArg = process.argv.find((a) => a.startsWith('--iterations='));
const iterations = iterArg ? Number(iterArg.split('=')[1]) : DEFAULT_ITERATIONS;

let password: string;
if (process.stdin.isTTY) {
  password = await askHidden('Password: ');
  const again = await askHidden('Same password again: ');
  if (password !== again) {
    console.error('The two passwords are different. Nothing was created.');
    process.exit(1);
  }
} else {
  password = await readStdin();
}
if (password.length < 10) {
  console.error('Please use at least 10 characters. Nothing was created.');
  process.exit(1);
}
console.log(await hashPassword(password, iterations));
