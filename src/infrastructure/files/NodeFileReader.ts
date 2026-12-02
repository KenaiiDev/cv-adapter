import * as fs from 'fs';
import type { FileReader } from '../../interfaces/FileReader.js';

export class NodeFileReader implements FileReader {
  read(path: string): Promise<string> {
    return fs.promises.readFile(path, 'utf8');
  }
}
