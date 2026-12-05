/**
 * The real mock server, as a process the test drives.
 *
 * The integration test runs against the server this repository ships: the same entry point,
 * the same fixture and the same WebSocket. The test starts it on a free port, reads what it
 * logs, and stops it when it is done.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { env, execPath } from 'node:process';
import { fileURLToPath } from 'node:url';

/** One line of the server's log: a frame, a fault or a close. */
export type ServerLine = {
  /** The way of a frame: in for a request, out for a Reply or a Push. */
  direction?: 'in' | 'out';
  /** The frame's kind: `hello`, `round`, `welcome`, `close`, ... */
  type?: string;
  /** True when the frame is a Replay of a Reply the server never wrote. */
  replayed?: boolean;
};

export type RealServerOptions = {
  /** The fixture the server runs on. The seed it draws its Results from is in the fixture. */
  fixture: string;
};

/**
 * The mock server, running.
 *
 * It answers on a free port, it logs every frame it reads and writes, and it can be stopped.
 */
export class RealServer {
  /** The url of the game endpoint, the way the browser would call it. */
  url = '';
  /** Every line the server logged, in the order it logged them. */
  readonly lines: ServerLine[] = [];

  private readonly child: ChildProcess;
  /** Every line the server wrote, the header and the log alike. */
  private readonly raw: string[] = [];
  /** What the server said when it went wrong. */
  private readonly errors: string[] = [];
  private buffer = '';

  private constructor(child: ChildProcess) {
    this.child = child;
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => this.read(chunk));
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      this.errors.push(chunk);
    });
  }

  /**
   * The repository root: the directory the mock server's entry point lives in.
   *
   * The client is a package of its own, so the server is found by walking up until its entry
   * point shows up, and not by counting the directories between here and there.
   */
  private static repositoryRoot(): string {
    let directory = dirname(fileURLToPath(import.meta.url));
    for (;;) {
      if (existsSync(join(directory, 'src', 'main.ts'))) {
        return directory;
      }
      const parent = dirname(directory);
      if (parent === directory) {
        throw new Error('the mock server is not in this repository');
      }
      directory = parent;
    }
  }

  /**
   * Starts the server and waits until it says where it listens.
   */
  static async start(options: RealServerOptions): Promise<RealServer> {
    const child = spawn(execPath, ['src/main.ts', '--fixture', options.fixture, '--faults', 'on'], {
      cwd: RealServer.repositoryRoot(),
      // Port zero asks the operating system for a free port, so the test never fights
      // with a server that is already up.
      env: { ...env, PORT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const server = new RealServer(child);
    try {
      const urlLine = await server.waitFor(
        server.raw,
        (line) => line.startsWith('url:'),
        'say where it listens',
      );
      server.url = urlLine.slice('url:'.length).trim();
    } catch (error) {
      // The server never came up: it does not stay running either.
      await server.stop();
      throw error;
    }
    return server;
  }

  /** Stops the server and waits for it to go. */
  async stop(): Promise<void> {
    if (this.child.exitCode !== null) {
      return;
    }
    await new Promise<void>((resolve) => {
      this.child.once('exit', () => resolve());
      this.child.kill();
    });
  }

  /** Reads what the server wrote, and keeps the log lines apart from the header. */
  private read(chunk: string): void {
    this.buffer += chunk;
    let cut = this.buffer.indexOf('\n');
    while (cut !== -1) {
      const line = this.buffer.slice(0, cut).trim();
      this.buffer = this.buffer.slice(cut + 1);
      this.raw.push(line);
      if (line.startsWith('{')) {
        // The server logs one JSON object per line.
        this.lines.push(JSON.parse(line) as ServerLine);
      }
      cut = this.buffer.indexOf('\n');
    }
  }

  /** Waits for the first line that matches, and returns it. */
  private async waitFor<T>(
    lines: T[],
    predicate: (line: T) => boolean,
    what: string,
    timeoutMs = 10_000,
  ): Promise<T> {
    const start = Date.now();
    for (;;) {
      const found = lines.find(predicate);
      if (found !== undefined) {
        return found;
      }
      if (this.child.exitCode !== null) {
        throw new Error(
          `the mock server stopped with code ${String(this.child.exitCode)}\n${this.errors.join('')}`,
        );
      }
      if (Date.now() - start > timeoutMs) {
        throw new Error(`the mock server did not ${what} in time\n${this.errors.join('')}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
}
