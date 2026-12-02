import type { GeneratedCVReview } from '../../interfaces/GeneratedCVReview.js';

/** Approval adapter for explicit `--yes` runs: approves every generated CV without prompting. */
export class AutoApproveCVReview implements GeneratedCVReview {
  isInteractive(): boolean {
    return false;
  }

  async review(): Promise<boolean> {
    return true;
  }
}
