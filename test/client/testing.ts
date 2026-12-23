import { TestBed } from '@angular/core/testing';

/** Let effects run and resources issue their requests (they start after a change-detection tick). */
export async function settle(): Promise<void> {
  TestBed.tick();
  await new Promise((r) => setTimeout(r));
}
