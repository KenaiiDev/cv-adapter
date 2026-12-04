export interface Logger {
  log(...args: any[]): void;
  error(...args: any[]): void;
  warn(...args: any[]): void;
}

export const defaultLogger: Logger = {
  log: (...args) => console.log(...args),
  error: (...args) => console.error(...args),
  warn: (...args) => console.warn(...args),
};
/** Logger for the MCP stdio server: stdout carries the protocol, so everything goes to stderr. */
export const stderrLogger: Logger = {
  log: (...args) => console.error(...args),
  error: (...args) => console.error(...args),
  warn: (...args) => console.error(...args),
};
