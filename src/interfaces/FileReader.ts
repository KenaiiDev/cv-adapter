export interface FileReader {
  read(path: string): Promise<string>;
}
