import { Command } from 'commander';
import { registerProjectCommands } from './commands/project.js';
import { registerDrawCommands } from './commands/draw.js';
import { registerSelectAndTransformCommands } from './commands/select-transform.js';
import { registerColorPaletteLayerAnimationCommands } from './commands/edit-meta.js';
import { registerIoCommands } from './commands/io.js';
import { registerStudioAndLiveCommands } from './commands/studio.js';

const program = new Command();

program
  .name('paf')
  .description('PixelArtFactory CLI — full Aseprite-style pixel art & animation engine for humans and AI agents')
  .version('0.1.0')
  .option('--json', 'Output machine-readable JSON', false);

let jsonFlagDetected = process.argv.includes('--json');

const isJson = () => jsonFlagDetected || Boolean(program.opts().json);

function attachJsonFlagRecursively(cmd: Command): void {
  for (const sub of cmd.commands) {
    if (!sub.options.some((o) => o.long === '--json')) {
      sub.option('--json', 'Output machine-readable JSON');
    }
    attachJsonFlagRecursively(sub);
  }
}

registerProjectCommands(program, isJson);
registerDrawCommands(program, isJson);
registerSelectAndTransformCommands(program, isJson);
registerColorPaletteLayerAnimationCommands(program, isJson);
registerIoCommands(program, isJson);
registerStudioAndLiveCommands(program, isJson);
attachJsonFlagRecursively(program);

program.hook('preAction', (thisCommand, actionCommand) => {
  if (thisCommand.opts().json || actionCommand.opts().json) {
    jsonFlagDetected = true;
  }
});

// Allow negative positional dx/dy in `paf transform shift <file> <dx> <dy>` without requiring `--`
function normalizeShiftArgs(argv: string[]): string[] {
  const out = [...argv];
  for (let i = 2; i < out.length - 3; i++) {
    if (out[i] === 'transform' && out[i + 1] === 'shift') {
      const dxArg = out[i + 3];
      const dyArg = out[i + 4];
      const isSignedNum = (s: string | undefined) => s !== undefined && /^-?\d+(\.\d+)?$/.test(s);
      if (isSignedNum(dxArg) && isSignedNum(dyArg)) {
        out.splice(i + 3, 2, '--dx', dxArg, '--dy', dyArg);
      }
      break;
    }
  }
  return out;
}

program.parseAsync(normalizeShiftArgs(process.argv)).catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  if (isJson()) {
    process.stderr.write(`${JSON.stringify({ ok: false, error: message })}\n`);
  } else {
    process.stderr.write(`Error: ${message}\n`);
  }
  process.exit(1);
});
