declare module 'node:sqlite' {
  export type Database = import('node:sqlite').DatabaseSync;
  export const Database: typeof import('node:sqlite').DatabaseSync;
  export type Statement = import('node:sqlite').StatementSync;
  export const Statement: typeof import('node:sqlite').StatementSync;
}
